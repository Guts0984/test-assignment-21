import { rows, type Db, type Storage } from '@app/db';
import { PHOTO_WIDTHS, variantKey } from '@app/shared';

const BATCH = 500;

export const photoKeys = (id: string, originalKey: string): string[] => [
  originalKey,
  ...PHOTO_WIDTHS.map((width) => variantKey(id, width)),
];

/** A job that gave up must not leave its photo or export "in progress" for ever. */
export const failAbandoned = (db: Db) => async () => {
  await db.pool.query(
    `UPDATE photos SET status = 'failed', error_code = 'PHOTO_PROCESSING_FAILED'
     WHERE status = 'processing' AND EXISTS (
       SELECT 1 FROM outbox o
       WHERE o.dedupe_key = 'photo:' || photos.id::text AND o.failed_at IS NOT NULL)`,
  );
  await db.pool.query(
    `UPDATE exports SET status = 'failed'
     WHERE status IN ('pending', 'running') AND EXISTS (
       SELECT 1 FROM outbox o
       WHERE o.dedupe_key = 'export:' || exports.id::text AND o.failed_at IS NOT NULL)`,
  );
};

/** Removes expired archives, uploads nobody used within a day, and replaced avatars. */
export const removeExpired = (db: Db, storage: Storage) => async () => {
  const archives = await rows<{ id: string; objectKey: string | null }>(
    db.pool,
    `SELECT id, object_key AS "objectKey" FROM exports
     WHERE expires_at < clock_timestamp() LIMIT $1`,
    [BATCH],
  );
  await storage.remove(archives.flatMap((a) => (a.objectKey ? [a.objectKey] : [])));
  await db.pool.query('DELETE FROM exports WHERE id = ANY($1::uuid[])', [
    archives.map((a) => a.id),
  ]);

  // The row goes first, under the same condition, so a photo attached meanwhile survives.
  const orphans = await rows<{ id: string; originalKey: string }>(
    db.pool,
    `DELETE FROM photos WHERE id IN (
       SELECT id FROM photos ph
       WHERE post_id IS NULL
         AND created_at < clock_timestamp() - interval '24 hours'
         AND NOT EXISTS (SELECT 1 FROM users u WHERE u.avatar_photo_id = ph.id)
       LIMIT $1
       FOR UPDATE SKIP LOCKED)
     RETURNING id, original_key AS "originalKey"`,
    [BATCH],
  );
  await storage.remove(orphans.flatMap((p) => photoKeys(p.id, p.originalKey)));
};
