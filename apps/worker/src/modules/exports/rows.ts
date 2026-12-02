import { rows, type Db } from '@app/db';
import { setTimeout } from 'node:timers/promises';

const BATCH = 500;
/** Rest after a batch, as a multiple of the time it took: an export must not slow readers down. */
const REST = 4;

type Keyed = { key: string };

/**
 * Walks a large result in keyset batches, so the memory used does not depend on its size.
 * Each query takes the last key of the previous batch.
 */
export const keyset = async function* <T extends Keyed>(
  db: Db,
  sql: string,
  userId: number,
  start: string,
  onBatch: () => Promise<void>,
): AsyncGenerator<T> {
  for (let after = start; ;) {
    const from = performance.now();
    const batch: T[] = await rows<T>(db.pool, sql, [userId, after, BATCH]);
    yield* batch;
    const last = batch.at(-1);
    if (!last || batch.length < BATCH) return;
    after = last.key;
    await onBatch();
    await setTimeout((performance.now() - from) * REST);
  }
};

export const POSTS = `
SELECT p.id::text AS key, p.id::text AS id, p.text, p.published_at AS "publishedAt",
       ARRAY(SELECT ph.id FROM photos ph WHERE ph.post_id = p.id ORDER BY ph.position) AS photos
FROM posts p
WHERE p.author_id = $1 AND p.deleted_at IS NULL AND p.id > $2::bigint
ORDER BY p.id LIMIT $3`;

export const COMMENTS = `
SELECT c.id::text AS key, c.id::text AS id, c.post_id::text AS "postId", c.text,
       c.created_at AS "createdAt"
FROM comments c
WHERE c.author_id = $1 AND c.id > $2::bigint
ORDER BY c.id LIMIT $3`;

/** For other people's posts only the id and the time: their content is not the liker's data. */
export const LIKES = `
SELECT l.post_id::text AS key, l.post_id::text AS "postId", l.created_at AS "likedAt"
FROM likes l
WHERE l.user_id = $1 AND l.post_id > $2::bigint
ORDER BY l.post_id LIMIT $3`;

/** The owner's originals: attached to live posts, or the current avatar. */
export const PHOTOS = `
SELECT ph.id::text AS key, ph.id, ph.original_key AS "originalKey"
FROM photos ph
WHERE ph.owner_id = $1 AND ph.id > $2::uuid AND ph.status = 'ready' AND (
  EXISTS (SELECT 1 FROM posts p WHERE p.id = ph.post_id AND p.deleted_at IS NULL)
  OR EXISTS (SELECT 1 FROM users u WHERE u.id = $1 AND u.avatar_photo_id = ph.id))
ORDER BY ph.id LIMIT $3`;

export const PROFILE = `
SELECT id, email, username, name, bio, is_private AS "isPrivate", created_at AS "createdAt"
FROM users WHERE id = $1`;
