import { rows } from '@app/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { scrollAll } from '../attacker/posts';
import { stack, type Person, type Stack } from './harness';

const READERS = 200;
const AUTHORS = 20;
const FOLLOWED = 6;

let s: Stack;
let authors: Person[];
let readers: Person[];
const followed = (reader: number) =>
  Array.from({ length: FOLLOWED }, (_, i) => authors[(reader + i * 3) % AUTHORS]!);

beforeAll(async () => {
  s = stack();
  await s.healthy();
  authors = await s.crowd(AUTHORS);
  readers = await s.crowd(READERS);
  for (let r = 0; r < READERS; r += 1) await s.follow([readers[r]!], followed(r));
});
afterAll(() => s.close());

describe('200 readers page while their authors publish', () => {
  it('no post twice, none missing between pages (compared with a database snapshot)', async () => {
    for (let round = 0; round < 6; round += 1) {
      await Promise.all(authors.map((a) => a.post('/api/posts', { text: `old ${round}` })));
    }
    // What existed when reading began, per author.
    const before = await rows<{ id: string; author: number }>(
      s.db.pool,
      `SELECT id::text AS id, author_id AS author FROM posts
       WHERE author_id = ANY($1::int[]) AND deleted_at IS NULL`,
      [authors.map((a) => a.id)],
    );
    expect(before).toHaveLength(AUTHORS * 6);

    const publishing = { on: true };
    let published = 0;
    const writer = (async () => {
      // 4 more posts each, within the limit of 10 per minute.
      for (let round = 0; round < 4 && publishing.on; round += 1) {
        const replies = await Promise.all(
          authors.map((a) => a.post('/api/posts', { text: `new ${round}` })),
        );
        published += replies.filter((r) => r.status === 201).length;
      }
    })();
    const seen = await Promise.all(readers.map((reader) => scrollAll(reader, '/api/feed', 3)));
    publishing.on = false;
    await writer;
    expect(published).toBeGreaterThan(0);

    const after = await rows<{ id: string; author: number }>(
      s.db.pool,
      `SELECT id::text AS id, author_id AS author FROM posts WHERE author_id = ANY($1::int[])`,
      [authors.map((a) => a.id)],
    );
    for (const [r, ids] of seen.entries()) {
      const mine = new Set(followed(r).map((a) => a.id));
      // Everything up to the newest post the reader saw, including what was published meanwhile:
      // a post that became visible late would be a hole.
      const top = BigInt(ids[0]!);
      const expected = after
        .filter((p) => mine.has(p.author) && BigInt(p.id) <= top)
        .map((p) => p.id);
      expect(new Set(ids).size, `reader ${r}: duplicates`).toBe(ids.length);
      const ordered = [...ids].sort((a, b) => (BigInt(a) < BigInt(b) ? 1 : -1));
      expect(ids, `reader ${r}: order`).toEqual(ordered);
      const got = new Set(ids);
      expect(
        expected.filter((id) => !got.has(id)),
        `reader ${r}: gaps`,
      ).toEqual([]);
    }
    await s.jobsDone();
  });
});
