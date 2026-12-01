import { rows } from '@app/db';
import type { TestApp } from './app';
import { pollUntil } from './race';

/** Every job of this database is done. Fails fast if one gave up. */
export const jobsDone = (app: TestApp, timeoutMs = 20_000) =>
  pollUntil(
    async () => {
      const [state] = await rows<{ open: number; failed: number; reason: string | null }>(
        app.db.pool,
        `SELECT count(*) FILTER (WHERE done_at IS NULL AND failed_at IS NULL)::int AS open,
                count(*) FILTER (WHERE failed_at IS NOT NULL)::int AS failed,
                max(last_error) FILTER (WHERE failed_at IS NOT NULL) AS reason
         FROM outbox`,
      );
      if (state?.failed) throw new Error(`a job failed: ${state.reason}`);
      return state?.open === 0;
    },
    timeoutMs,
    'outbox drained',
  );

/** Followers without creating thousands of accounts through the API. */
export const addFollowers = async (app: TestApp, authorId: number, count: number, tag: string) => {
  await app.db.pool.query(
    `WITH fans AS (
       INSERT INTO users (email, password_hash, username, name)
       SELECT $2 || i || '@example.com', 'x', $2 || i, 'Fan ' || i FROM generate_series(1, $3) i
       RETURNING id
     ), edges AS (
       INSERT INTO follows (follower_id, followee_id) SELECT id, $1 FROM fans
     ), counters AS (
       INSERT INTO user_counters (user_id, following_count) SELECT id, 1 FROM fans
     )
     UPDATE user_counters SET follower_count = follower_count + $3 WHERE user_id = $1`,
    [authorId, tag, count],
  );
};
