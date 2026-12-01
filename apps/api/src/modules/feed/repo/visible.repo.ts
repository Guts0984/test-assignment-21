import { canSeePostsSql, inFeedSql, likeCountSql, rows, type Queryable } from '@app/db';
import type { PostState } from '@app/shared';

/** Fresh counters of the posts on screen; a post no longer visible is simply absent. */
export const postStates = (db: Queryable, viewer: number, ids: readonly string[]) =>
  rows<PostState>(
    db,
    `SELECT p.id::text AS id,
            ${likeCountSql('p.id')} AS "likeCount",
            coalesce(c.comment_count, 0) AS "commentCount",
            EXISTS (SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = $1) AS "likedByMe",
            ${inFeedSql('$1::int', 'p.author_id')} AS "inFeed"
     FROM posts p
     JOIN users u ON u.id = p.author_id
     LEFT JOIN post_counters c ON c.post_id = p.id
     WHERE p.id = ANY($2::bigint[]) AND p.deleted_at IS NULL
       AND ${canSeePostsSql('$1::int', 'u.id', 'u.is_private')}`,
    [viewer, ids],
  );
