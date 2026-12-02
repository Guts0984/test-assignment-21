import { canSeePostsSql, likeCountSql, pgErrorCode, type Db } from '@app/db';
import type { LikeState } from '@app/shared';

export type LikeOp = { readonly userId: number; readonly postId: string; readonly liked: boolean };

/**
 * One statement, and therefore one transaction, for a whole batch:
 * - only posts the person may see are touched;
 * - a like row appears or disappears at most once, however often it is asked for;
 * - the counter moves, by one delta row per post, only for rows that really changed;
 * - one notification job per post and second, due when that second is over, so that it
 *   accounts for every like of it.
 * - the commit does not wait for the disk. If the Postgres server itself dies, likes of the last
 *   moments are lost together with their counter deltas, so the counters still match.
 * Rows are written in key order, which keeps concurrent batches from deadlocking.
 */
const APPLY = `
WITH relaxed AS MATERIALIZED (
  -- For this transaction only: the answer does not wait for the disk.
  SELECT set_config('synchronous_commit', 'off', true) AS done
), input AS (
  SELECT t.* FROM relaxed, unnest($1::int[], $2::bigint[], $3::bool[]) AS t(user_id, post_id, liked)
  WHERE relaxed.done IS NOT NULL
), visible AS (
  SELECT i.user_id, i.post_id, i.liked, u.id AS author_id
  FROM input i
  JOIN posts p ON p.id = i.post_id AND p.deleted_at IS NULL
  JOIN users u ON u.id = p.author_id
  WHERE ${canSeePostsSql('i.user_id', 'u.id', 'u.is_private')}
), counts AS (
  -- Once per post, not once per like: a hot post sums the same pending deltas for everybody.
  SELECT once.post_id, ${likeCountSql('once.post_id')} AS count
  FROM (SELECT DISTINCT post_id FROM visible) once
), added AS (
  INSERT INTO likes (post_id, user_id)
  SELECT post_id, user_id FROM visible WHERE liked ORDER BY post_id, user_id
  ON CONFLICT DO NOTHING
  RETURNING post_id, user_id
), removed AS (
  DELETE FROM likes l USING visible v
  WHERE NOT v.liked AND l.post_id = v.post_id AND l.user_id = v.user_id
  RETURNING l.post_id, l.user_id
), changed AS (
  SELECT post_id, user_id, 1 AS delta FROM added
  UNION ALL SELECT post_id, user_id, -1 FROM removed
), moved AS (
  SELECT post_id, sum(delta)::int AS delta FROM changed GROUP BY post_id
), deltas AS (
  INSERT INTO counter_deltas (post_id, likes)
  SELECT post_id, delta FROM moved WHERE delta <> 0
), jobs AS (
  INSERT INTO outbox (kind, dedupe_key, payload, available_at)
  SELECT DISTINCT ON (c.post_id)
         'notify',
         'notify:like:' || c.post_id || ':' || floor(extract(epoch FROM bucket.ends)),
         jsonb_build_object('type', 'like', 'recipientId', v.author_id,
           'postId', c.post_id::text, 'actorId', c.user_id,
           'added', true, 'at', to_char(bucket.ends AT TIME ZONE 'UTC',
                                        'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
         bucket.ends
  FROM changed c
  JOIN visible v ON v.post_id = c.post_id AND v.user_id = c.user_id
  CROSS JOIN (SELECT date_trunc('second', clock_timestamp()) + interval '1 second' AS ends) bucket
  WHERE c.user_id <> v.author_id
  ORDER BY c.post_id, c.delta DESC
  ON CONFLICT (dedupe_key) DO NOTHING
)
SELECT v.user_id AS "userId", v.post_id::text AS "postId", v.liked,
       c.count + coalesce(m.delta, 0) AS "likeCount"
FROM visible v
JOIN counts c ON c.post_id = v.post_id
LEFT JOIN moved m ON m.post_id = v.post_id`;

type Applied = LikeState & { userId: number; postId: string };

const DEADLOCK = '40P01';
const ATTEMPTS = 4;

const run = async (db: Db, params: unknown[]): Promise<Applied[]> => {
  for (let attempt = 1; ; attempt += 1) {
    try {
      // Named, so each connection parses and plans it once: that was half of its time.
      const { rows } = await db.pool.query<Applied>({
        name: 'apply-likes',
        text: APPLY,
        values: params,
      });
      return rows;
    } catch (error) {
      if (attempt >= ATTEMPTS || pgErrorCode(error) !== DEADLOCK) throw error;
    }
  }
};

/** `undefined` for a post that does not exist or the person may not see. */
export const applyLikes = async (
  db: Db,
  batch: readonly LikeOp[],
): Promise<(LikeState | undefined)[]> => {
  const applied = await run(db, [
    batch.map((op) => op.userId),
    batch.map((op) => op.postId),
    batch.map((op) => op.liked),
  ]);
  const byKey = new Map(
    applied.map(({ userId, postId, liked, likeCount }) => [
      `${userId}:${postId}`,
      { liked, likeCount },
    ]),
  );
  return batch.map((op) => byKey.get(`${op.userId}:${op.postId}`));
};
