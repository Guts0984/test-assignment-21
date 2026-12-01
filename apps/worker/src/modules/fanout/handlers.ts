import { rows, withTx, type Db } from '@app/db';
import type { JobPayload } from '@app/shared';
import type { Emit } from '../realtime/emitter';

/** Reports progress and keeps the job's lease. Throws when the job now belongs to another run. */
export type Progress = (saved?: Record<string, unknown>) => Promise<void>;

type Post = { authorId: number; distribute: boolean };

/**
 * Pushes one chunk of followers. The primary key of feed_entries makes a repeated chunk a
 * no-op, so a run that was killed anywhere can simply be run again: each follower ends up with
 * the post exactly once. The last chunk marks the post distributed in the same transaction.
 */
const pushChunk = (db: Db, postId: string, authorId: number, after: number, size: number) =>
  withTx(db.pool, async (tx) => {
    const [chunk] = await rows<{ last: number | null; size: number; ids: number[] }>(
      tx,
      `WITH chunk AS (
         SELECT follower_id FROM follows
         WHERE followee_id = $2 AND follower_id > $3
         ORDER BY follower_id LIMIT $4
       ), added AS (
         INSERT INTO feed_entries (user_id, post_id, author_id)
         SELECT follower_id, $1, $2 FROM chunk
         ON CONFLICT DO NOTHING
       )
       SELECT max(follower_id) AS last, count(*)::int AS size,
              coalesce(array_agg(follower_id), '{}') AS ids
       FROM chunk`,
      [postId, authorId, after, size],
    );
    const done = (chunk?.size ?? 0) < size;
    if (done) await tx.query(`UPDATE posts SET fanout = 'pushed' WHERE id = $1`, [postId]);
    return { done, last: chunk?.last ?? after, ids: chunk?.ids ?? [] };
  });

export const fanout =
  (db: Db, chunkSize: number, emit: Emit) =>
  async ({ postId, after }: JobPayload<'fanout'>, progress: Progress): Promise<void> => {
    const [post] = await rows<Post>(
      db.pool,
      `SELECT author_id AS "authorId", fanout = 'pending' AND deleted_at IS NULL AS distribute
       FROM posts WHERE id = $1`,
      [postId],
    );
    if (!post?.distribute) return;
    for (let from = after; ;) {
      const chunk = await pushChunk(db, postId, post.authorId, from, chunkSize);
      emit(chunk.ids, 'feed.new', { postId, authorId: post.authorId });
      if (chunk.done) return;
      from = chunk.last;
      // A restarted job continues from here instead of from the beginning.
      await progress({ after: from });
    }
  };

const BATCH = 5000;

export const backfill =
  (db: Db) =>
  async ({ followerId, authorId }: JobPayload<'backfill'>, progress: Progress) => {
    for (let before: string | null = null; ;) {
      const [batch]: { last: string | null; size: number }[] = await rows(
        db.pool,
        `WITH batch AS (
           SELECT id FROM posts
           WHERE author_id = $2 AND deleted_at IS NULL AND ($3::bigint IS NULL OR id < $3)
             AND EXISTS (SELECT 1 FROM follows WHERE follower_id = $1 AND followee_id = $2)
           ORDER BY id DESC LIMIT $4
         ), added AS (
           INSERT INTO feed_entries (user_id, post_id, author_id)
           SELECT $1, id, $2 FROM batch
           ON CONFLICT DO NOTHING
         )
         SELECT min(id)::text AS last, count(*)::int AS size FROM batch`,
        [followerId, authorId, before, BATCH],
      );
      if ((batch?.size ?? 0) < BATCH) return;
      before = batch?.last ?? null;
      await progress();
    }
  };
