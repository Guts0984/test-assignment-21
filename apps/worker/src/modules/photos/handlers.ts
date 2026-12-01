import { rows, type Db, type Storage } from '@app/db';
import { variantKey, type JobPayload, type PhotoErrorCode } from '@app/shared';
import { buffer } from 'node:stream/consumers';
import type { Emit } from '../realtime/emitter';
import { decode } from './domain/decode';
import { makeVariants, type Variant } from './domain/variants';

type Pending = { ownerId: number; originalKey: string };

export type PhotoDeps = {
  readonly db: Db;
  readonly storage: Storage;
  readonly emit: Emit;
  readonly maxPixels: number;
};

/** `undefined` error: success. Only a photo still being processed changes. */
const finish = async (
  { db, emit }: PhotoDeps,
  photoId: string,
  ownerId: number,
  result: { width: number; height: number } | { error: PhotoErrorCode },
) => {
  const failed = 'error' in result;
  await db.pool.query(
    `UPDATE photos SET status = $2, error_code = $3, width = $4, height = $5
     WHERE id = $1 AND status = 'processing'`,
    [
      photoId,
      failed ? 'failed' : 'ready',
      failed ? result.error : null,
      failed ? null : result.width,
      failed ? null : result.height,
    ],
  );
  emit([ownerId], 'photo.updated', { photoId, status: failed ? 'failed' : 'ready' });
};

type Rendered =
  | { readonly error: PhotoErrorCode }
  | { readonly width: number; readonly height: number; readonly variants: Variant[] };

const render = async (file: Buffer, maxPixels: number): Promise<Rendered> => {
  const picture = await decode(file, maxPixels);
  if (!picture.ok) return { error: picture.error };
  const { width, height } = picture.value;
  return { width, height, variants: await makeVariants(picture.value) };
};

/** Idempotent: the same keys are written again with the same content. */
export const photo =
  (deps: PhotoDeps) =>
  async ({ photoId }: JobPayload<'photo'>) => {
    const [row] = await rows<Pending>(
      deps.db.pool,
      `SELECT owner_id AS "ownerId", original_key AS "originalKey"
       FROM photos WHERE id = $1 AND status = 'processing'`,
      [photoId],
    );
    if (!row) return;
    const file = await buffer(await deps.storage.get(row.originalKey));
    // A decoder that throws means a broken file: retrying cannot repair it.
    const outcome = await render(file, deps.maxPixels).catch((): Rendered => ({
      error: 'PHOTO_UNREADABLE',
    }));
    if ('variants' in outcome) {
      await Promise.all(
        outcome.variants.map((v) =>
          deps.storage.put(variantKey(photoId, v.width), v.data, v.data.length, 'image/webp'),
        ),
      );
    }
    await finish(deps, photoId, row.ownerId, outcome);
  };
