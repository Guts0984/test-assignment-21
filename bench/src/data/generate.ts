import { rows, type Db, type Storage } from '@app/db';
import { PHOTO_WIDTHS, variantKey } from '@app/shared';
import sharp from 'sharp';
import { DATA } from '../config';
import * as sql from './sql';

const UPLOADERS = 16;

/** Real files for the photos near the top of the first reader's feed. */
const storePhotos = async (db: Db, storage: Storage) => {
  const shown = await rows<{ id: string }>(
    db.pool,
    `SELECT ph.id FROM feed_entries e JOIN photos ph ON ph.post_id = e.post_id
     WHERE e.user_id = $1 ORDER BY e.post_id DESC LIMIT 150`,
    [DATA.readers.first],
  );
  const noise = await sharp({
    create: {
      width: 1280,
      height: 960,
      channels: 3,
      background: { r: 90, g: 140, b: 190 },
      noise: { type: 'gaussian', mean: 128, sigma: 12 },
    },
  })
    .blur(1)
    .toBuffer({ resolveWithObject: true });
  const variants = await Promise.all(
    PHOTO_WIDTHS.map(async (width) => ({
      width,
      data: await sharp(noise.data, { raw: noise.info }).resize({ width }).webp().toBuffer(),
    })),
  ).catch(async () => {
    const jpeg = await sharp({
      create: { width: 1280, height: 960, channels: 3, background: { r: 90, g: 140, b: 190 } },
    })
      .jpeg()
      .toBuffer();
    return Promise.all(
      PHOTO_WIDTHS.map(async (width) => ({
        width,
        data: await sharp(jpeg).resize({ width }).webp().toBuffer(),
      })),
    );
  });
  const uploads = shown.flatMap(({ id }) => variants.map((v) => ({ id, ...v })));
  const uploader = async (first: number) => {
    for (let i = first; i < uploads.length; i += UPLOADERS) {
      const file = uploads[i];
      if (!file) return;
      await storage.put(variantKey(file.id, file.width), file.data, file.data.length, 'image/webp');
    }
  };
  await Promise.all(Array.from({ length: UPLOADERS }, (_, first) => uploader(first)));
};

/** Rebuilt after the rows are in: one sorted pass instead of an update per row. */
const LATE_INDEXES = [
  'follows_followee',
  'follows_followee_recent',
  'likes_post_recent',
  'likes_user',
  'search_words_word',
  'search_keys_key',
] as const;

/**
 * For the load only, whose result can always be made again: no flushes, and at this log level no
 * log either for tables emptied in the same transaction. Both need the server to start again, and
 * the measured server runs without any of it.
 */
const LOADING = {
  wal_level: 'minimal',
  max_wal_senders: '0',
  fsync: 'off',
  full_page_writes: 'off',
} as const;

const alterSystem = async (db: Db, statements: readonly string[]) => {
  const client = await db.pool.connect();
  try {
    for (const statement of statements) await client.query(statement);
  } finally {
    client.release(true);
  }
};

/** Loads the whole data set straight into the database, in under a minute. */
export const generate = async (
  db: Db,
  storage: Storage,
  /** Restarts the server, waits until it answers and flushes its disk. */
  restart: () => Promise<void>,
  log: (m: string) => void,
) => {
  const nowIso = new Date().toISOString();
  const began = performance.now();
  const timed = async (name: string, work: () => Promise<unknown>) => {
    const from = performance.now();
    await work();
    log(`  ${name}: ${((performance.now() - from) / 1000).toFixed(1)} s`);
  };
  const settings = Object.entries(LOADING);
  await timed('prepare', async () => {
    await alterSystem(
      db,
      settings.map(([name, value]) => `ALTER SYSTEM SET ${name} = '${value}'`),
    );
    await restart();
  });
  const client = await db.pool.connect();
  const step = (name: string, statements: readonly string[]) =>
    timed(name, async () => {
      for (const statement of statements) {
        await client.query(statement, statement.includes('$1') ? [nowIso] : []);
      }
    });
  try {
    // The generator is consistent by construction, so foreign-key triggers are skipped.
    await client.query('SET session_replication_role = replica');
    await client.query('SET synchronous_commit = off');
    await client.query(`SET maintenance_work_mem = '256MB'`);
    await client.query(`SET work_mem = '128MB'`);
    await client.query('BEGIN');
    await client.query('TRUNCATE users, likes, search_keys CASCADE');
    const late = await rows<{ definition: string }>(
      client,
      'SELECT indexdef AS definition FROM pg_indexes WHERE indexname = ANY($1)',
      [LATE_INDEXES],
    );
    for (const name of LATE_INDEXES) await client.query(`DROP INDEX ${name}`);
    await step('users and posts', [sql.USERS, sql.POSTS, sql.STAR_POSTS]);
    await step('follows', sql.FOLLOWS);
    await step('feed entries', sql.FEED_ENTRIES);
    await step('likes, comments, photos', sql.ENGAGEMENT);
    await step('counters', sql.COUNTERS);
    await step(
      'indexes',
      late.map(({ definition }) => definition),
    );
    await step('commit', ['COMMIT']);
    await step('analyze', ['VACUUM ANALYZE']);
  } finally {
    client.release(true);
  }
  await timed('flush', () =>
    alterSystem(db, [
      ...settings.map(([name]) => `ALTER SYSTEM RESET ${name}`),
      'SELECT pg_reload_conf()',
      'CHECKPOINT',
    ]),
  );
  await timed('back to normal', restart);
  await timed('photo files', () => storePhotos(db, storage));
  return (performance.now() - began) / 1000;
};
