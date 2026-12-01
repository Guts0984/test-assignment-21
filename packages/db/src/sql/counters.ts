import type { Pool } from 'pg';
import { rows, withTx, type Queryable } from '../tx';

/**
 * A post's like count: the folded total plus what has not been folded in yet. Both are read in
 * the caller's one statement, so the sum is exact at every moment, with or without a worker.
 */
export const likeCountSql = (postId: string): string =>
  `(coalesce((SELECT pc.like_count FROM post_counters pc WHERE pc.post_id = ${postId}), 0)
    + coalesce((SELECT sum(d.likes) FROM counter_deltas d WHERE d.post_id = ${postId}), 0))::int`;

export type Mismatch = {
  readonly kind: 'likes' | 'comments' | 'followers' | 'following';
  readonly id: string;
  readonly stored: number;
  readonly actual: number;
};

/**
 * Every counter that differs from a recount of the source tables. One statement, so it reads
 * one snapshot and reports no false mismatches while writes are going on.
 */
const MISMATCHES = `
WITH l AS (SELECT post_id, count(*)::int AS n FROM likes GROUP BY post_id),
     c AS (SELECT post_id, count(*)::int AS n FROM comments GROUP BY post_id),
     d AS (SELECT post_id, sum(likes)::int AS n FROM counter_deltas GROUP BY post_id),
     fr AS (SELECT followee_id AS user_id, count(*)::int AS n FROM follows GROUP BY followee_id),
     fg AS (SELECT follower_id AS user_id, count(*)::int AS n FROM follows GROUP BY follower_id),
     post AS (
       SELECT p.id, coalesce(pc.like_count, 0) + coalesce(d.n, 0) AS likes,
              coalesce(pc.comment_count, 0) AS comments,
              coalesce(l.n, 0) AS true_likes, coalesce(c.n, 0) AS true_comments
       FROM posts p
       LEFT JOIN post_counters pc ON pc.post_id = p.id
       LEFT JOIN d ON d.post_id = p.id
       LEFT JOIN l ON l.post_id = p.id
       LEFT JOIN c ON c.post_id = p.id),
     person AS (
       SELECT u.id, coalesce(uc.follower_count, 0) AS followers,
              coalesce(uc.following_count, 0) AS following,
              coalesce(fr.n, 0) AS true_followers, coalesce(fg.n, 0) AS true_following
       FROM users u
       LEFT JOIN user_counters uc ON uc.user_id = u.id
       LEFT JOIN fr ON fr.user_id = u.id
       LEFT JOIN fg ON fg.user_id = u.id)
SELECT 'likes' AS kind, id::text, likes AS stored, true_likes AS actual
  FROM post WHERE likes <> true_likes
UNION ALL SELECT 'comments', id::text, comments, true_comments
  FROM post WHERE comments <> true_comments
UNION ALL SELECT 'followers', id::text, followers, true_followers
  FROM person WHERE followers <> true_followers
UNION ALL SELECT 'following', id::text, following, true_following
  FROM person WHERE following <> true_following
`;

export const counterMismatches = (db: Queryable): Promise<Mismatch[]> =>
  rows<Mismatch>(db, MISMATCHES);

/** Sets every counter from the source tables. For loading data while nothing else writes. */
export const rebuildCounters = async (db: Queryable): Promise<void> => {
  await db.query('DELETE FROM counter_deltas');
  await db.query(`
    INSERT INTO post_counters (post_id, like_count, comment_count)
    SELECT p.id,
           (SELECT count(*) FROM likes l WHERE l.post_id = p.id),
           (SELECT count(*) FROM comments c WHERE c.post_id = p.id)
    FROM posts p
    ON CONFLICT (post_id) DO UPDATE
      SET like_count = excluded.like_count, comment_count = excluded.comment_count`);
  await db.query(`
    INSERT INTO user_counters (user_id, follower_count, following_count)
    SELECT u.id,
           (SELECT count(*) FROM follows f WHERE f.followee_id = u.id),
           (SELECT count(*) FROM follows f WHERE f.follower_id = u.id)
    FROM users u
    ON CONFLICT (user_id) DO UPDATE
      SET follower_count = excluded.follower_count, following_count = excluded.following_count`);
};

/**
 * Folds the pending like deltas into the totals, in one statement: a reader sees either the old
 * total with the deltas or the new total without them. A visible unlike implies a visible like,
 * so a total never goes below zero. One folder at a time.
 */
export const foldCounterDeltas = (pool: Pool): Promise<void> =>
  withTx(pool, async (tx) => {
    const [lock] = await rows<{ free: boolean }>(
      tx,
      `SELECT pg_try_advisory_xact_lock(hashtextextended('fold-counters', 0)) AS free`,
    );
    if (!lock?.free) return;
    await tx.query(`
      WITH taken AS (DELETE FROM counter_deltas RETURNING post_id, likes),
      summed AS (SELECT post_id, sum(likes)::int AS likes FROM taken GROUP BY post_id)
      UPDATE post_counters c SET like_count = c.like_count + s.likes
      FROM summed s WHERE c.post_id = s.post_id`);
  });

/**
 * The safety net: recounts everything in one snapshot and corrects what differs. Nothing should
 * ever differ, so what it returns is worth a log line.
 */
export const reconcileCounters = (pool: Pool): Promise<Mismatch[]> =>
  withTx(
    pool,
    async (tx) => {
      const wrong = await counterMismatches(tx);
      for (const { kind, id, stored, actual } of wrong) {
        const difference = actual - stored;
        if (kind === 'likes') {
          await tx.query('INSERT INTO counter_deltas (post_id, likes) VALUES ($1, $2)', [
            id,
            difference,
          ]);
        } else if (kind === 'comments') {
          await tx.query(
            'UPDATE post_counters SET comment_count = comment_count + $2 WHERE post_id = $1',
            [id, difference],
          );
        } else {
          const column = kind === 'followers' ? 'follower_count' : 'following_count';
          await tx.query(`UPDATE user_counters SET ${column} = ${column} + $2 WHERE user_id = $1`, [
            id,
            difference,
          ]);
        }
      }
      return wrong;
    },
    'repeatable read',
  );
