import { notBlockedSql, rows, type Db, type Queryable } from '@app/db';
import type { Comment } from '@app/shared';
import type { Jobs } from '../../../infra/jobs';
import { notify } from '../../notifications/repo/notify';
import { visiblePostAuthor } from '../../posts/repo/posts.repo';

type CommentRow = {
  id: string;
  text: string;
  createdAt: Date;
  authorId: number;
  username: string;
  name: string;
  avatarPhotoId: string | null;
};

const select = (where: string) => `
SELECT c.id::text AS id, c.text, c.created_at AS "createdAt", u.id AS "authorId",
       u.username, u.name, u.avatar_photo_id AS "avatarPhotoId"
FROM comments c JOIN users u ON u.id = c.author_id
WHERE ${where}`;

const toComment = (row: CommentRow): Comment => ({
  id: row.id,
  text: row.text,
  createdAt: row.createdAt.toISOString(),
  author: {
    id: row.authorId,
    username: row.username,
    name: row.name,
    avatarPhotoId: row.avatarPhotoId,
  },
});

const query = async (db: Queryable, sql: string, params: readonly unknown[]) =>
  (await rows<CommentRow>(db, sql, params)).map(toComment);

/** Newest first. Comments of people in a block with the viewer are left out. */
export const listComments = async (
  db: Db,
  viewer: number,
  postId: string,
  before: string | undefined,
  limit: number,
): Promise<Comment[] | undefined> => {
  if ((await visiblePostAuthor(db.pool, viewer, postId)) === undefined) return undefined;
  return query(
    db.pool,
    `${select(`c.post_id = $2 AND ($3::bigint IS NULL OR c.id < $3)
        AND ${notBlockedSql('$1::int', 'c.author_id')}`)}
     ORDER BY c.id DESC LIMIT $4`,
    [viewer, postId, before ?? null, limit],
  );
};

export const addComment = (
  jobs: Jobs,
  author: number,
  postId: string,
  text: string,
): Promise<Comment | undefined> =>
  jobs.transaction(async (tx, emit) => {
    const postAuthor = await visiblePostAuthor(tx, author, postId);
    if (postAuthor === undefined) return undefined;
    const [inserted] = await rows<{ id: string }>(
      tx,
      'INSERT INTO comments (post_id, author_id, text) VALUES ($1, $2, $3) RETURNING id',
      [postId, author, text],
    );
    await tx.query(
      'UPDATE post_counters SET comment_count = comment_count + 1 WHERE post_id = $1',
      [postId],
    );
    await notify(emit, {
      type: 'comment',
      recipientId: postAuthor,
      postId,
      actorId: author,
      added: true,
    });
    const [comment] = await query(tx, select('c.id = $1'), [inserted?.id]);
    return comment;
  });
