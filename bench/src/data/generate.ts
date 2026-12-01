import { rows, type Db, type Storage } from '@app/db';
import { PHOTO_WIDTHS, variantKey } from '@app/shared';
import sharp from 'sharp';
import { DATA } from '../config';
import * as sql from './sql';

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
  for (const { id } of shown) {
    await Promise.all(
      variants.map((v) =>
        storage.put(variantKey(id, v.width), v.data, v.data.length, 'image/webp'),
      ),
    );
  }
};

/** Loads the whole data set straight into the database, in under a minute. */
export const generate = async (db: Db, storage: Storage, log: (m: string) => void) => {
  const nowIso = new Date().toISOString();
  const began = performance.now();
  const client = await db.pool.connect();
  const step = async (name: string, statements: readonly string[]) => {
    const from = performance.now();
    for (const statement of statements) {
      await client.query(statement, statement.includes('$1') ? [nowIso] : []);
    }
    log(`  ${name}: ${((performance.now() - from) / 1000).toFixed(1)} s`);
  };
  try {
    // The generator is consistent by construction, so foreign-key triggers are skipped.
    await client.query('SET session_replication_role = replica');
    await client.query('SET synchronous_commit = off');
    await client.query(`SET maintenance_work_mem = '256MB'`);
    await step('users and posts', [sql.USERS, sql.POSTS, sql.STAR_POSTS]);
    await step('follows', sql.FOLLOWS);
    await step('feed entries', sql.FEED_ENTRIES);
    await step('likes, comments, photos', sql.ENGAGEMENT);
    await step('counters', sql.COUNTERS);
    await step('analyze', ['VACUUM ANALYZE', 'CHECKPOINT']);
    await client.query('RESET session_replication_role');
  } finally {
    client.release(true);
  }
  await storePhotos(db, storage);
  return (performance.now() - began) / 1000;
};
