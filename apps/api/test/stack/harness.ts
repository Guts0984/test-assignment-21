import { createDb, rows } from '@app/db';
import { execFile } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { signAccessToken } from '../../src/modules/auth/domain/tokens';
import { testEnvSource } from '../attacker/env';
import { client, type Client } from '../attacker/client';
import { pollUntil } from '../attacker/race';

/** Must match scripts/test-stack.mjs. */
export const STACK = {
  project: 'social-feed-test',
  port: 8180,
  postgresPort: 54421,
  edgeNetwork: 'social-feed-test_edge',
} as const;

const run = promisify(execFile);
const env = testEnvSource();

export const stack = () => {
  const databaseUrl = new URL(env['DATABASE_URL'] ?? '');
  databaseUrl.port = String(STACK.postgresPort);
  const db = createDb({ connectionString: databaseUrl.toString(), max: 20 });

  /** A signed-in person created straight in the database, so crowds cost nothing. */
  const person = async (options: { private?: boolean } = {}): Promise<Person> => {
    const [created] = await crowd(1, options);
    return created!;
  };

  const crowd = async (count: number, options: { private?: boolean } = {}) => {
    const tag = `s_${randomBytes(5).toString('hex')}_`;
    const created = await rows<{ id: number; username: string }>(
      db.pool,
      `WITH made AS (
         INSERT INTO users (email, password_hash, username, name, is_private)
         SELECT $1 || i || '@stack.example.com', 'x', $1 || i, 'Stack ' || i, $3
         FROM generate_series(1, $2) i RETURNING id, username
       ), counters AS (INSERT INTO user_counters (user_id) SELECT id FROM made)
       SELECT id, username FROM made ORDER BY id`,
      [tag, count, options.private ?? false],
    );
    return Promise.all(
      created.map(async ({ id, username }): Promise<Person> => {
        const http = client({ port: STACK.port, ip: '127.0.0.1' });
        const session = { userId: id, familyId: randomUUID() };
        const token = await signAccessToken(env['JWT_ACCESS_SECRET'] ?? '', 900, session);
        http.cookies.set('at', token);
        return { ...http, id, username };
      }),
    );
  };

  const containers = async (service: string): Promise<string[]> => {
    const { stdout } = await run('docker', [
      'ps',
      '--all',
      '--filter',
      `label=com.docker.compose.project=${STACK.project}`,
      '--filter',
      `label=com.docker.compose.service=${service}`,
      '--format',
      '{{.Names}}',
    ]);
    return stdout.split('\n').filter(Boolean).sort();
  };

  const docker = (...args: string[]) => run('docker', args, { maxBuffer: 10_000_000 });

  const healthy = () =>
    pollUntil(
      async () => {
        const { stdout } = await docker(
          'ps',
          '--filter',
          `label=com.docker.compose.project=${STACK.project}`,
          '--filter',
          'health=healthy',
          '--format',
          '{{.Names}}',
        );
        return stdout.split('\n').filter((name) => /-api-\d/.test(name)).length === 3;
      },
      60_000,
      'three healthy api copies',
    );

  const jobsDone = (timeoutMs = 60_000) =>
    pollUntil(
      async () => {
        const [state] = await rows<{ open: number; failed: number }>(
          db.pool,
          `SELECT count(*) FILTER (WHERE done_at IS NULL AND failed_at IS NULL)::int AS open,
                  count(*) FILTER (WHERE failed_at IS NOT NULL)::int AS failed FROM outbox`,
        );
        if (state?.failed) throw new Error('a job failed');
        return state?.open === 0;
      },
      timeoutMs,
      'outbox drained',
    );

  const follow = (followers: readonly { id: number }[], authors: readonly { id: number }[]) =>
    db.pool.query(
      `WITH edges AS (
         INSERT INTO follows (follower_id, followee_id)
         SELECT f, a FROM unnest($1::int[]) f, unnest($2::int[]) a WHERE f <> a
         ON CONFLICT DO NOTHING RETURNING follower_id, followee_id
       ), following AS (
         UPDATE user_counters u SET following_count = following_count + e.n
         FROM (SELECT follower_id, count(*) AS n FROM edges GROUP BY 1) e
         WHERE u.user_id = e.follower_id
       )
       UPDATE user_counters u SET follower_count = follower_count + e.n
       FROM (SELECT followee_id, count(*) AS n FROM edges GROUP BY 1) e
       WHERE u.user_id = e.followee_id`,
      [followers.map((p) => p.id), authors.map((p) => p.id)],
    );

  return {
    db,
    person,
    crowd,
    containers,
    docker,
    healthy,
    jobsDone,
    follow,
    close: db.close,
  };
};

export type Person = Client & { readonly id: number; readonly username: string };
export type Stack = ReturnType<typeof stack>;
