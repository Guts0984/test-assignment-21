import { canSeePostsSql, namedRows, type Queryable } from '@app/db';
import type { PostCard } from '@app/shared';

type CardRow = Omit<PostCard, 'publishedAt' | 'author'> & {
  publishedAt: Date;
  authorId: number;
  username: string;
  name: string;
  avatarPhotoId: string | null;
};

const CARDS = `
SELECT p.id::text AS id, p.text, p.published_at AS "publishedAt",
       u.id AS "authorId", u.username, u.name, u.avatar_photo_id AS "avatarPhotoId",
       (coalesce(c.like_count, 0) + coalesce(pending.likes, 0))::int AS "likeCount",
       coalesce(c.comment_count, 0) AS "commentCount",
       EXISTS (SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = $1) AS "likedByMe",
       coalesce((SELECT json_agg(json_build_object('id', ph.id, 'width', ph.width,
                                                   'height', ph.height) ORDER BY ph.position)
                 FROM photos ph WHERE ph.post_id = p.id AND ph.status = 'ready'), '[]') AS photos
FROM posts p
JOIN users u ON u.id = p.author_id
LEFT JOIN post_counters c ON c.post_id = p.id
-- The deltas not folded into the counters yet, read once for the page and not once per post.
LEFT JOIN (SELECT post_id, sum(likes) AS likes FROM counter_deltas
           WHERE post_id = ANY($2::bigint[]) GROUP BY post_id) pending ON pending.post_id = p.id
WHERE p.id = ANY($2::bigint[]) AND p.deleted_at IS NULL
  AND ${canSeePostsSql('$1::int', 'u.id', 'u.is_private')}
ORDER BY p.id DESC`;

const toCard = ({ authorId, username, name, avatarPhotoId, ...row }: CardRow): PostCard => ({
  ...row,
  publishedAt: row.publishedAt.toISOString(),
  author: { id: authorId, username, name, avatarPhotoId },
});

/**
 * The single place where posts become what a viewer sees. It applies the visibility rule
 * itself, so an id from any source (feed, cache, request) shows nothing it should not.
 * One statement however many ids are asked for.
 */
export const loadCards = async (
  db: Queryable,
  viewer: number,
  ids: readonly string[],
): Promise<PostCard[]> =>
  ids.length === 0 ? [] : (await namedRows<CardRow>(db, 'cards', CARDS, [viewer, ids])).map(toCard);
