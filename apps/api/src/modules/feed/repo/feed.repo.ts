import { inFeedSql, rows, type Queryable } from '@app/db';

/**
 * A feed is what was distributed to the viewer plus the posts of followed people that are not
 * distributed yet. The second part makes the feed complete without waiting for the worker or
 * for Redis. Every row is checked against the follow graph as it is now, so an unfollow, a
 * block or a deletion takes effect with the next read.
 */
const candidates = (range: string) => `
WITH candidates AS (
  SELECT e.post_id AS id
  FROM feed_entries e
  JOIN posts p ON p.id = e.post_id AND p.deleted_at IS NULL
  WHERE e.user_id = $1 AND ${range.replaceAll('$id', 'e.post_id')}
    AND ${inFeedSql('$1::int', 'e.author_id')}
  UNION
  SELECT p.id
  FROM follows f
  JOIN posts p ON p.author_id = f.followee_id
  WHERE f.follower_id = $1 AND p.fanout = 'pending' AND p.deleted_at IS NULL
    AND ${range.replaceAll('$id', 'p.id')}
    AND ${inFeedSql('$1::int', 'p.author_id')}
)
SELECT id FROM candidates ORDER BY id DESC LIMIT $3`;

const OLDER = candidates('($2::bigint IS NULL OR $id < $2)');
const NEWER = candidates('$id > $2::bigint');

export const olderFeedIds = (
  db: Queryable,
  viewer: number,
  before: string | undefined,
  limit: number,
) => rows<{ id: string }>(db, OLDER, [viewer, before ?? null, limit]);

export const newerFeedIds = (db: Queryable, viewer: number, after: string, limit: number) =>
  rows<{ id: string }>(db, NEWER, [viewer, after, limit]);
