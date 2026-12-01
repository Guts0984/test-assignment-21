import { rows, type Queryable } from '../tx';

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
     fr AS (SELECT followee_id AS user_id, count(*)::int AS n FROM follows GROUP BY followee_id),
     fg AS (SELECT follower_id AS user_id, count(*)::int AS n FROM follows GROUP BY follower_id),
     post AS (
       SELECT p.id, coalesce(pc.like_count, 0) AS likes, coalesce(pc.comment_count, 0) AS comments,
              coalesce(l.n, 0) AS true_likes, coalesce(c.n, 0) AS true_comments
       FROM posts p
       LEFT JOIN post_counters pc ON pc.post_id = p.id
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
