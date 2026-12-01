import { rows, type Db } from '@app/db';
import type { JobPayload } from '@app/shared';
import type { Progress } from '../fanout/handlers';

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

export const purgePost =
  (db: Db) =>
  async ({ postId }: JobPayload<'purgePost'>) => {
    await db.pool.query(
      `DELETE FROM feed_entries e USING posts p
       WHERE p.id = $1 AND p.deleted_at IS NOT NULL AND e.post_id = p.id
         AND e.user_id IN (
           SELECT follower_id FROM follows WHERE followee_id = p.author_id
           UNION ALL SELECT p.author_id)`,
      [postId],
    );
  };
