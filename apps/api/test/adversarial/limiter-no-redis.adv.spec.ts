import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newIdentity } from '../attacker/actors';
import { startApp, type TestApp } from '../attacker/app';
import { client } from '../attacker/client';
import { pollUntil } from '../attacker/race';
import { redisProxy } from '../attacker/redis-proxy';

let app: TestApp;
let redis: Awaited<ReturnType<typeof redisProxy>>;
beforeAll(async () => {
  redis = await redisProxy();
  app = await startApp({ REDIS_URL: redis.url, RL_LOGIN_IP_EMAIL_MAX: '3' });
});
afterAll(async () => {
  await app.close();
  await redis.stop();
});

const hammer = async (n: number) => {
  const http = client({ port: app.port });
  const email = newIdentity().email;
  const statuses: number[] = [];
  for (let i = 0; i < n; i += 1) {
    const reply = await http.post('/api/auth/login', { email, password: 'wrong-password' });
    statuses.push(reply.status);
  }
  return statuses;
};

describe('limiter without Redis', () => {
  it('keeps limiting from memory, with no server errors, and returns to Redis', async () => {
    await pollUntil(async () => app.redis.client.status === 'ready', 5_000, 'redis ready');
    expect(await hammer(5)).toEqual([401, 401, 401, 429, 429]);

    await redis.stop();
    expect(await hammer(5)).toEqual([401, 401, 401, 429, 429]);

    await redis.start();
    await pollUntil(async () => app.redis.client.status === 'ready', 5_000, 'redis back');
    expect(await hammer(5)).toEqual([401, 401, 401, 429, 429]);
    const keys = await app.redis.client.keys(`${app.env.REDIS_KEY_PREFIX}:rl:*`);
    expect(keys.length).toBeGreaterThan(0);
  });

  it('starts and serves while Redis has never been reachable', async () => {
    const dead = await startApp({ REDIS_URL: 'redis://127.0.0.1:1' });
    const reply = await client({ port: dead.port }).post('/api/auth/register', newIdentity());
    expect(reply.status).toBe(202);
    await dead.close();
  });
});
