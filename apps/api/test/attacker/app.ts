import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { inject } from 'vitest';
import { createApp } from '../../src/app.factory';
import { parseEnv } from '../../src/config/env.schema';
import { DB, REDIS } from '../../src/infra/tokens';
import { createScratchDatabase, type Db, type RedisHandle } from '@app/db';
import { testEnvSource } from './env';

export type TestApp = Awaited<ReturnType<typeof startApp>>;

/**
 * A real application on an ephemeral port, on real Postgres and Redis. Rate limits are the
 * realistic ones from `.env.example` unless a test overrides them.
 */
export const startApp = async (
  overrides: Readonly<Record<string, string>> = {},
  onQuery?: (sql: string) => void,
) => {
  const { adminUrl, template } = inject('database');
  const database = await createScratchDatabase(
    adminUrl,
    `${template}_${randomBytes(6).toString('hex')}`,
    template,
  );
  const parsed = parseEnv({
    ...testEnvSource(),
    NODE_ENV: 'test',
    DATABASE_URL: database.url,
    // Own namespace, so parallel test files never share limiter counters or caches.
    REDIS_KEY_PREFIX: `t_${randomBytes(6).toString('hex')}`,
    // Loopback clients are not the trusted proxy, exactly like a client that reaches api directly.
    EDGE_SUBNET: '192.0.2.0/24',
    ...overrides,
  });
  if (!parsed.ok) throw new Error(parsed.problems.join('; '));
  const app = await createApp({ env: parsed.env, ...(onQuery ? { onQuery } : {}) });
  await app.listen(0, '127.0.0.1');
  const redis = app.get<RedisHandle>(REDIS);
  // With the server deliberately away there is nothing to wait for.
  if (!overrides['REDIS_URL']) await redis.ready();
  const { port } = app.getHttpServer().address() as AddressInfo;
  return {
    app,
    env: parsed.env,
    db: app.get<Db>(DB),
    redis,
    port,
    close: async () => {
      await app.close();
      await database.drop();
    },
  };
};
