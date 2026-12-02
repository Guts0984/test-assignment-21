import { rows, type Db, type Storage } from '@app/db';
import { variantKey, type JobPayload, type PhotoErrorCode } from '@app/shared';
import { buffer } from 'node:stream/consumers';
import type { Emit } from '../realtime/emitter';
import sharp from 'sharp';
import { createGate, type Gate } from './domain/gate';
import { readHeader } from './domain/header';
import { render as renderHere, type Rendered } from './domain/render';
import { isShrinkable, photoWeight, pixelLimit } from './domain/weight';
import { hasNativeHeic, heicToJpeg } from './native-heic';
import { renderInThread } from './run-in-thread';

type Pending = { ownerId: number; originalKey: string };

export type PhotoDeps = {
  readonly db: Db;
  readonly storage: Storage;
  readonly emit: Emit;
  readonly maxPixels: number;
  /** Lower limit for pictures that cannot be shrunk while read (HEIC, PNG, progressive JPEG). */
  readonly maxUnshrinkablePixels: number;
  /** The limit for HEIC where the native decoder is installed. */
  readonly maxHeicPixels: number;
  /** Photos that run in parallel; a heavy photo takes all of them. */
  readonly concurrency: number;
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

/**
 * The header decides before any pixel is decoded: the pixel limit, and how much of the worker
 * the photo takes (a heavy one runs alone). Decoding itself happens in a thread.
 */
const render = async (file: Buffer, deps: PhotoDeps, gate: Gate): Promise<Rendered> => {
  // A header that cannot be read means a broken file: retrying cannot repair it.
  const header = await readHeader(file).catch(() => undefined);
  if (!header) return { error: 'PHOTO_UNREADABLE' };
  const native = header.kind === 'heic' && hasNativeHeic;
  const small = header.pixels <= deps.maxUnshrinkablePixels;
  if (native) {
    if (header.pixels > deps.maxHeicPixels) return { error: 'PHOTO_TOO_MANY_PIXELS' };
    // Two ordinary ones fit into the memory budget together, a large one runs alone.
    return gate.run(small ? deps.concurrency / 2 : deps.concurrency, async () => {
      try {
        return await renderHere(await heicToJpeg(file), deps.maxHeicPixels, true);
      } catch {
        return { error: 'PHOTO_UNREADABLE' } as const;
      }
    });
  }
  const limit = pixelLimit(header, deps.maxPixels, deps.maxUnshrinkablePixels);
  if (header.pixels > limit) return { error: 'PHOTO_TOO_MANY_PIXELS' };
  // A baseline JPEG is shrunk while it is read: cheap, and sharp already works off the event
  // loop, so a thread would only add its own memory. The rest decode whole, and HEIC does so
  // synchronously in wasm: those go to a thread of their own.
  return gate.run(photoWeight(header, deps.concurrency), () =>
    isShrinkable(header)
      ? // A decoder that throws means a broken file: retrying cannot repair it.
        renderHere(file, limit).catch((): Rendered => ({ error: 'PHOTO_UNREADABLE' }))
      : renderInThread({ file, maxPixels: limit, sharpThreads: sharp.concurrency() }),
  );
};

/** Idempotent: the same keys are written again with the same content. */
export const photo = (deps: PhotoDeps) => {
  const gate = createGate(deps.concurrency);
  return async ({ photoId }: JobPayload<'photo'>) => {
    const [row] = await rows<Pending>(
      deps.db.pool,
      `SELECT owner_id AS "ownerId", original_key AS "originalKey"
       FROM photos WHERE id = $1 AND status = 'processing'`,
      [photoId],
    );
    if (!row) return;
    const file = await buffer(await deps.storage.get(row.originalKey));
    // A crashed thread rejects here on purpose, so that the runner retries the job.
    const outcome = await render(file, deps, gate);
    if ('variants' in outcome) {
      await Promise.all(
        outcome.variants.map((v) => {
          // A thread's answer arrives as a plain Uint8Array; the storage client wants a Buffer.
          const data = Buffer.from(v.data.buffer, v.data.byteOffset, v.data.length);
          return deps.storage.put(variantKey(photoId, v.width), data, data.length, 'image/webp');
        }),
      );
    }
    await finish(deps, photoId, row.ownerId, outcome);
  };
};
