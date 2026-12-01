import { rows, type Db, type Storage } from '@app/db';
import type { JobPayload } from '@app/shared';
import type { Progress } from '../fanout/handlers';
import type { Emit } from '../realtime/emitter';
import { photoKeys } from '../sweepers/sweepers';

const BATCH = 5000;

/** Reading already hides these entries; removing them only gives the space back. */
export const cleanupFeed =
  (db: Db) =>
  async ({ followerId, authorId }: JobPayload<'cleanupFeed'>, progress: Progress) => {
    for (;;) {
      const removed = await rows(
        db.pool,
        `DELETE FROM feed_entries WHERE user_id = $1 AND post_id IN (
           SELECT post_id FROM feed_entries
           WHERE user_id = $1 AND author_id = $2
             AND NOT EXISTS (SELECT 1 FROM follows WHERE follower_id = $1 AND followee_id = $2)
           LIMIT $3)
         RETURNING 1`,
        [followerId, authorId, BATCH],
      );
      if (removed.length < BATCH) return;
      await progress();
    }
  };

export type PurgeDeps = { readonly db: Db; readonly storage: Storage; readonly emit: Emit };

/** Clears a deleted post from feeds and storage, and tells the screens that may show it. */
export const purgePost =
  ({ db, storage, emit }: PurgeDeps) =>
  async ({ postId }: JobPayload<'purgePost'>, progress: Progress) => {
    for (let after = 0; ;) {
      const [batch] = await rows<{ ids: number[] | null }>(
        db.pool,
        `WITH readers AS (
           SELECT f.follower_id AS id FROM follows f JOIN posts p ON p.author_id = f.followee_id
           WHERE p.id = $1 AND p.deleted_at IS NOT NULL AND f.follower_id > $2
           ORDER BY f.follower_id LIMIT $3
         ), gone AS (
           DELETE FROM feed_entries WHERE post_id = $1 AND user_id IN (SELECT id FROM readers)
         )
         SELECT array_agg(id ORDER BY id) AS ids FROM readers`,
        [postId, after, BATCH],
      );
      const ids = batch?.ids ?? [];
      emit(ids, 'post.removed', { postId });
      if (ids.length < BATCH) break;
      after = ids.at(-1) ?? after;
      await progress();
    }
    await db.pool.query(
      `DELETE FROM feed_entries e USING posts p
       WHERE p.id = $1 AND p.deleted_at IS NOT NULL AND e.post_id = p.id
         AND e.user_id = p.author_id`,
      [postId],
    );
    const photos = await rows<{ id: string; originalKey: string }>(
      db.pool,
      `SELECT ph.id, ph.original_key AS "originalKey" FROM photos ph
       JOIN posts p ON p.id = ph.post_id
       WHERE p.id = $1 AND p.deleted_at IS NOT NULL`,
      [postId],
    );
    await storage.remove(photos.flatMap((p) => photoKeys(p.id, p.originalKey)));
    await db.pool.query('DELETE FROM photos WHERE id = ANY($1::uuid[])', [photos.map((p) => p.id)]);
  };
