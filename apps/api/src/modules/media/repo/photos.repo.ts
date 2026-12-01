import { canSeePostsSql, canSeeProfileSql, rows, type Db } from '@app/db';
import { originalKey, type PhotoErrorCode } from '@app/shared';
import type { Jobs } from '../../../infra/jobs';

export const insertPhoto = (jobs: Jobs, owner: number, id: string, purpose: string) =>
  jobs.transaction(async (tx, emit) => {
    await tx.query(
      'INSERT INTO photos (id, owner_id, purpose, original_key) VALUES ($1, $2, $3, $4)',
      [id, owner, purpose, originalKey(id)],
    );
    await emit('photo', { photoId: id }, id);
  });

export type PhotoState = {
  id: string;
  status: 'processing' | 'ready' | 'failed';
  errorCode: PhotoErrorCode | null;
};

export const findOwnPhoto = async (db: Db, owner: number, id: string) =>
  (
    await rows<PhotoState>(
      db.pool,
      `SELECT id, status, error_code AS "errorCode" FROM photos WHERE id = $1 AND owner_id = $2`,
      [id, owner],
    )
  )[0];

/**
 * Who may see a photo's pixels: the owner; for an avatar, whoever sees the profile; for a post
 * photo, whoever sees the post right now. An unpublished photo is the owner's alone.
 */
const VIEWABLE = `
SELECT ph.purpose FROM photos ph JOIN users u ON u.id = ph.owner_id
WHERE ph.id = $2 AND ph.status = 'ready' AND (
  ph.owner_id = $1
  OR (ph.purpose = 'avatar' AND u.avatar_photo_id = ph.id
      AND ${canSeeProfileSql('$1::int', 'u.id')})
  OR EXISTS (SELECT 1 FROM posts p WHERE p.id = ph.post_id AND p.deleted_at IS NULL
             AND ${canSeePostsSql('$1::int', 'u.id', 'u.is_private')}))
  AND NOT EXISTS (SELECT 1 FROM posts p WHERE p.id = ph.post_id AND p.deleted_at IS NOT NULL)`;

export const viewablePhoto = async (db: Db, viewer: number, id: string) =>
  (await rows<{ purpose: 'post' | 'avatar' }>(db.pool, VIEWABLE, [viewer, id]))[0];
