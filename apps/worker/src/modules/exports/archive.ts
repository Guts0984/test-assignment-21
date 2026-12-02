import { rows, type Db, type Storage } from '@app/db';
import { PassThrough, Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { ZipFile } from 'yazl';
import { COMMENTS, keyset, LIKES, PHOTOS, POSTS, PROFILE } from './rows';

const EXTENSIONS: Readonly<Record<string, string>> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/heic': '.heic',
};

const LINES_PER_CHUNK = 500;

/** One JSON document per line, produced as the zip writer asks for it. */
const jsonLines = (source: AsyncIterable<{ key: string }>): Readable =>
  Readable.from(
    (async function* () {
      let chunk = '';
      let count = 0;
      for await (const { key: _, ...row } of source) {
        chunk += `${JSON.stringify(row)}\n`;
        count += 1;
        if (count % LINES_PER_CHUNK === 0) {
          yield chunk;
          chunk = '';
        }
      }
      if (chunk) yield chunk;
    })(),
    { objectMode: false },
  );

type PhotoRow = { key: string; id: string; originalKey: string };

export type ArchiveDeps = { readonly db: Db; readonly storage: Storage };

/**
 * Writes the zip into storage while it is being built: rows are read in batches, photos are
 * streamed one at a time, and nothing is held whole in memory or on disk.
 */
export const writeArchive = async (
  { db, storage }: ArchiveDeps,
  userId: number,
  objectKey: string,
  onBatch: () => Promise<void>,
): Promise<void> => {
  const zip = new ZipFile();
  const output = new PassThrough();
  const [profile] = await rows(db.pool, PROFILE, [userId]);
  zip.addBuffer(Buffer.from(JSON.stringify(profile, null, 2)), 'profile.json');
  const table = (name: string, sql: string) => {
    zip.addReadStreamLazy(name, (open) => {
      open(null, jsonLines(keyset(db, sql, userId, '0', onBatch)));
    });
  };
  table('posts.jsonl', POSTS);
  table('comments.jsonl', COMMENTS);
  table('likes.jsonl', LIKES);
  const start = '00000000-0000-0000-0000-000000000000';
  for await (const photo of keyset<PhotoRow>(db, PHOTOS, userId, start, onBatch)) {
    const extension = EXTENSIONS[(await storage.type(photo.originalKey)) ?? ''] ?? '';
    // Already compressed formats are stored as they are.
    zip.addReadStreamLazy(`photos/${photo.id}${extension}`, { compress: false }, (open) => {
      storage.get(photo.originalKey).then(
        (stream) => {
          open(null, stream);
        },
        (error: unknown) => {
          open(error, Readable.from([]));
        },
      );
    });
  }
  const failed = new Promise<never>((_, reject) => {
    zip.on('error', reject);
  });
  zip.end();
  const upload = storage.put(objectKey, output, undefined, 'application/zip');
  await Promise.race([
    failed,
    Promise.all([pipeline(zip.outputStream as Readable, output), upload]),
  ]);
};
