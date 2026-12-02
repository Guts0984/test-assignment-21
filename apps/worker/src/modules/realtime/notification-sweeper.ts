import { rows, type Db } from '@app/db';
import type { Emit } from './emitter';

const BATCH = 500;
const SLOW_MS = 5;

/**
 * Tells people their notifications changed, at most once per interval each, however many
 * workers run: claiming a row and stamping it is one statement. A change that arrives inside
 * the interval stays marked and goes out when it ends, so the last one is never lost.
 */
export const sweepNotifications = (db: Db, emit: Emit, intervalMs: number) => async () => {
  for (;;) {
    const from = performance.now();
    // Waits for a writer holding a row instead of skipping it: a busy recipient's row is
    // locked almost all the time. The condition is re-checked after the wait, so two sweepers
    // cannot both claim it. Rows are locked in id order, so they cannot deadlock each other.
    const claimed = await rows<{ userId: number }>(
      db.pool,
      `UPDATE notify_state SET last_emit_at = clock_timestamp(), dirty_at = NULL
       WHERE user_id IN (
         SELECT user_id FROM notify_state
         WHERE dirty_at IS NOT NULL
           AND (last_emit_at IS NULL
                OR last_emit_at <= clock_timestamp() - make_interval(secs => $1::float / 1000))
         ORDER BY user_id LIMIT $2
         FOR UPDATE)
       RETURNING user_id AS "userId"`,
      [intervalMs, BATCH],
    );
    emit(
      claimed.map((row) => row.userId),
      'notifications.changed',
      {},
    );
    // The interval runs from the moment of sending: a slow commit must not shorten the next one.
    if (claimed.length > 0 && performance.now() - from > SLOW_MS) {
      await db.pool.query(
        'UPDATE notify_state SET last_emit_at = clock_timestamp() WHERE user_id = ANY($1::int[])',
        [claimed.map((row) => row.userId)],
      );
    }
    if (claimed.length < BATCH) return;
  }
};
