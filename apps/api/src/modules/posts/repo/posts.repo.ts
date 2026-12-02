import { canSeePostsSql, canSeeProfileSql, rows, type Db, type Queryable } from '@app/db';
import { err, ok, type CreatePostInput, type Result } from '@app/shared';
import type { PoolClient } from 'pg';
import type { Jobs } from '../../../infra/jobs';

/** The author, when the post exists, is not deleted and the viewer may see it. */
export const visiblePostAuthor = async (
  db: Queryable,
  viewer: number,
  postId: string,
): Promise<number | undefined> => {
  const [post] = await rows<{ authorId: number }>(
    db,
    `SELECT p.author_id AS "authorId" FROM posts p JOIN users u ON u.id = p.author_id
     WHERE p.id = $2 AND p.deleted_at IS NULL
       AND ${canSeePostsSql('$1::int', 'u.id', 'u.is_private')}`,
    [viewer, postId],
  );
  return post?.authorId;
};

const attachPhotos = async (
  tx: PoolClient,
  author: number,
  postId: string,
  photoIds: readonly string[],
): Promise<boolean> => {
  if (photoIds.length === 0) return true;
  // Only the author's own processed photos that no post has taken yet.
  const attached = await rows(
    tx,
    `UPDATE photos SET post_id = $2, position = wanted.position - 1
     FROM unnest($3::uuid[]) WITH ORDINALITY AS wanted(id, position)
     WHERE photos.id = wanted.id AND photos.owner_id = $1 AND photos.post_id IS NULL
       AND photos.purpose = 'post' AND photos.status = 'ready'
     RETURNING 1`,
    [author, postId, photoIds],
  );
  return attached.length === photoIds.length;
};

class Rollback extends Error {}

/** Returns once everything committed before it is on disk: its own commit waits for the log. */
const flushCommits = (db: Db) => db.pool.query(`SELECT pg_logical_emit_message(true, 'posts', '')`);

export const createPost = async (
  db: Db,
  jobs: Jobs,
  author: number,
  input: CreatePostInput,
): Promise<Result<string, 'photos_unavailable'>> => {
  try {
    const created = await jobs.transaction(async (tx, emit) => {
      // Taking the post id waits for other publishers (see migration 0008): a stalled one must
      // delay the rest by seconds at most, so both waits are bounded for this transaction only.
      // The commit itself does not wait for the disk, because it holds that lock: one publisher
      // after another would wait in line. The author's answer waits for it below instead, where
      // all publishers share one flush.
      await tx.query(
        `SELECT set_config('lock_timeout', '2s', true),
                set_config('idle_in_transaction_session_timeout', '2s', true),
                set_config('synchronous_commit', 'off', true)`,
      );
      const [post] = await rows<{ id: string }>(
        tx,
        'INSERT INTO posts (author_id, text) VALUES ($1, $2) RETURNING id',
        [author, input.text],
      );
      const id = post?.id ?? '';
      await tx.query('INSERT INTO post_counters (post_id) VALUES ($1)', [id]);
      // The author reads their own post from their feed the moment this commits.
      await tx.query('INSERT INTO feed_entries (user_id, post_id, author_id) VALUES ($1, $2, $1)', [
        author,
        id,
      ]);
      if (!(await attachPhotos(tx, author, id, input.photoIds))) throw new Rollback();
      await emit('fanout', { postId: id }, id);
      return ok(id);
    });
    await flushCommits(db);
    return created;
  } catch (error) {
    if (error instanceof Rollback) return err('photos_unavailable' as const);
    throw error;
  }
};

export const deletePost = (jobs: Jobs, author: number, postId: string): Promise<boolean> =>
  jobs.transaction(async (tx, emit) => {
    const deleted = await rows(
      tx,
      `UPDATE posts SET deleted_at = clock_timestamp()
       WHERE id = $1 AND author_id = $2 AND deleted_at IS NULL RETURNING 1`,
      [postId, author],
    );
    if (deleted.length === 0) return false;
    await emit('purgePost', { postId }, postId);
    return true;
  });

/** `undefined`: there is no such profile for this viewer. */
export const profilePostIds = async (
  db: Db,
  viewer: number,
  username: string,
  before: string | undefined,
  limit: number,
): Promise<{ id: string }[] | undefined> => {
  const [author] = await rows<{ id: number; open: boolean }>(
    db.pool,
    `SELECT u.id, ${canSeePostsSql('$1::int', 'u.id', 'u.is_private')} AS open
     FROM users u WHERE u.username = $2 AND ${canSeeProfileSql('$1::int', 'u.id')}`,
    [viewer, username],
  );
  if (!author) return undefined;
  if (!author.open) return [];
  return rows<{ id: string }>(
    db.pool,
    `SELECT id FROM posts
     WHERE author_id = $1 AND deleted_at IS NULL AND ($2::bigint IS NULL OR id < $2)
     ORDER BY id DESC LIMIT $3`,
    [author.id, before ?? null, limit],
  );
};
