import { originalKey } from '@app/shared';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { enqueue } from '../jobs/outbox';
import type { Storage } from '../storage';
import { rows, withTx } from '../tx';
import { gradientPng } from './png';

/** Every fifth demo post gets one to three photos. */
const EVERY = 5;

/**
 * Uploads originals and leaves the processing to the worker, the same path real uploads take.
 * Safe to repeat: only seeded posts without photos are touched.
 */
export const seedPhotos = async (pool: Pool, storage: Storage, authors: readonly string[]) => {
  const posts = await rows<{ id: string; authorId: number; index: number }>(
    pool,
    `SELECT p.id::text AS id, p.author_id AS "authorId",
            (row_number() OVER (ORDER BY p.id))::int AS index
     FROM posts p JOIN users u ON u.id = p.author_id WHERE u.email = ANY($1::text[])`,
    [authors],
  );
  const taken = new Set(
    (await rows<{ id: string }>(pool, 'SELECT DISTINCT post_id::text AS id FROM photos')).map(
      (row) => row.id,
    ),
  );
  for (const post of posts.filter((p) => p.index % EVERY === 0 && !taken.has(p.id))) {
    const count = 1 + (post.index % 3);
    for (let position = 0; position < count; position += 1) {
      const id = randomUUID();
      const portrait = (post.index + position) % 2 === 0;
      const file = gradientPng(portrait ? 900 : 1400, portrait ? 1200 : 1000, post.index);
      await storage.put(originalKey(id), file, file.length, 'image/png');
      await withTx(pool, async (tx) => {
        await tx.query(
          `INSERT INTO photos (id, owner_id, purpose, post_id, position, original_key)
           VALUES ($1, $2, 'post', $3, $4, $5)`,
          [id, post.authorId, post.id, position, originalKey(id)],
        );
        await enqueue(tx, 'photo', { photoId: id }, id);
      });
    }
  }
};
