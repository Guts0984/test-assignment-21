import argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createScratchDatabase } from '../src/migrations';
import { createDb, type Db } from '../src/pool';
import { SEED_POST_COUNT, SEED_USER_COUNT, seedEmail } from '../src/seed/plan';
import { seed } from '../src/seed/seed';
import { seedPhotos } from '../src/seed/photos';
import { createStorage } from '../src/storage';
import { testStorageOptions } from './env';
import { counterMismatches } from '../src/sql/counters';
import { canSeePostsSql } from '../src/sql/visibility';
import { rows } from '../src/tx';

const options = {
  password: 'demo-password-123',
  argon2: { memoryCost: 8192, timeCost: 2 },
  nowMs: Date.now(),
};

let db: Db;
let drop: () => Promise<void>;

beforeAll(async () => {
  // Its own database: the seed has fixed e-mails and usernames.
  const scratch = await createScratchDatabase(
    inject('databaseUrl'),
    `test_seed_${randomBytes(6).toString('hex')}`,
  );
  db = createDb({ connectionString: scratch.url, max: 4 });
  drop = scratch.drop;
});
afterAll(async () => {
  await db.close();
  await drop();
});

const count = async (sql: string) => {
  const [row] = await rows<{ n: number }>(db.pool, `SELECT count(*)::int AS n FROM ${sql}`);
  return row!.n;
};

describe('seed', () => {
  it('runs once, even when two containers start it together', async () => {
    const outcomes = await Promise.all([seed(db.pool, options), seed(db.pool, options)]);
    expect(outcomes.sort()).toEqual(['seeded', 'skipped']);
    expect(await seed(db.pool, options)).toBe('skipped');
    expect(await count('users')).toBe(SEED_USER_COUNT);
    expect(await count('posts')).toBe(SEED_POST_COUNT);
  });

  it('has private accounts, blocks, requests, likes and comments', async () => {
    expect(await count('users WHERE is_private')).toBeGreaterThan(0);
    for (const table of ['blocks', 'follow_requests', 'likes', 'comments', 'notification_groups']) {
      expect(await count(table), table).toBeGreaterThan(0);
    }
  });

  it('is consistent: counters match and nobody engaged with a post they cannot see', async () => {
    expect(await counterMismatches(db.pool)).toEqual([]);
    const hidden = `(SELECT post_id, user_id FROM likes
        UNION ALL SELECT post_id, author_id FROM comments) e
      JOIN posts p ON p.id = e.post_id JOIN users u ON u.id = p.author_id
      WHERE NOT ${canSeePostsSql('e.user_id', 'u.id', 'u.is_private')}`;
    expect(await count(hidden)).toBe(0);
  });

  it('adds photos once, each with a processing job and a stored original', async () => {
    const storage = createStorage(testStorageOptions());
    await storage.ensureBucket();
    const emails = Array.from({ length: SEED_USER_COUNT }, (_, i) => seedEmail(i));
    await seedPhotos(db.pool, storage, emails);
    const photos = await count('photos');
    await seedPhotos(db.pool, storage, emails);
    expect(await count('photos')).toBe(photos);
    expect(await count(`outbox WHERE kind = 'photo'`)).toBe(photos);
    expect(await count('(SELECT 1 FROM photos GROUP BY post_id) p')).toBe(SEED_POST_COUNT / 5);
    const [one] = await rows<{ key: string }>(
      db.pool,
      'SELECT original_key AS key FROM photos LIMIT 1',
    );
    expect(await storage.size(one!.key)).toBeGreaterThan(1000);
  }, 60_000);

  it('stores a login that works with the documented password', async () => {
    const [row] = await rows<{ password_hash: string }>(
      db.pool,
      'SELECT password_hash FROM users WHERE email = $1',
      [seedEmail(0)],
    );
    expect(await argon2.verify(row!.password_hash, options.password)).toBe(true);
  });
});
