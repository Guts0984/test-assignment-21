import { inFeedSql, namedRows, type Queryable } from '@app/db';

/** Larger than any post id, so that the first page is an ordinary range of the index. */
const NEWEST = '9223372036854775807';

/**
 * A feed is what was distributed to the viewer plus the posts of followed people that are not
 * distributed yet. The second part makes the feed complete without waiting for the worker or
 * for Redis. Every row is checked against the follow graph as it is now, so an unfollow, a
 * block or a deletion takes effect with the next read.
 *
 * Each part walks an index newest first and stops after one page, so the cost depends on the
 * page and not on how much history the viewer has or how deep they are in it.
 */
const candidates = (range: (id: string) => string) => `
SELECT id FROM (
  (SELECT e.post_id AS id
   FROM feed_entries e
   JOIN posts p ON p.id = e.post_id AND p.deleted_at IS NULL
   WHERE e.user_id = $1 AND ${range('e.post_id')}
     AND ${inFeedSql('$1::int', 'e.author_id')}
   ORDER BY e.post_id DESC
   LIMIT $3)
  UNION
  (SELECT p.id
   FROM posts p
   WHERE p.fanout = 'pending' AND p.deleted_at IS NULL AND ${range('p.id')}
     AND ${inFeedSql('$1::int', 'p.author_id')}
   ORDER BY p.id DESC
   LIMIT $3)
) AS candidates
ORDER BY id DESC LIMIT $3`;

const OLDER = candidates((id) => `${id} < $2::bigint`);
const NEWER = candidates((id) => `${id} > $2::bigint`);

export const olderFeedIds = (
  db: Queryable,
  viewer: number,
  before: string | undefined,
  limit: number,
) => namedRows<{ id: string }>(db, 'feed-older', OLDER, [viewer, before ?? NEWEST, limit]);

export const newerFeedIds = (db: Queryable, viewer: number, after: string, limit: number) =>
  namedRows<{ id: string }>(db, 'feed-newer', NEWER, [viewer, after, limit]);
