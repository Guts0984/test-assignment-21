import { canSeePosts, canSeeProfile, postIdTimeMs } from '@app/shared';
import { randomBytes } from 'node:crypto';
import { afterAll, describe, expect, inject, it } from 'vitest';
import { createDb } from '../src/pool';
import {
  counterMismatches,
  foldCounterDeltas,
  likeCountSql,
  reconcileCounters,
} from '../src/sql/counters';
import { canSeePostsSql, canSeeProfileSql } from '../src/sql/visibility';
import { pgErrorCode, rows } from '../src/tx';

const db = createDb({ connectionString: inject('databaseUrl'), max: 5 });
afterAll(db.close);

const CHECK_VIOLATION = '23514';
const UNIQUE_VIOLATION = '23505';

const rejection = (promise: Promise<unknown>) =>
  promise.then(
    () => 'accepted',
    (error: unknown) => pgErrorCode(error),
  );

const user = async (isPrivate = false) => {
  const tag = randomBytes(6).toString('hex');
  const [row] = await rows<{ id: number }>(
    db.pool,
    `INSERT INTO users (email, password_hash, username, name, is_private)
     VALUES ($1, 'x', $2, 'n', $3) RETURNING id`,
    [`${tag}@example.com`, `u_${tag}`, isPrivate],
  );
  return row!.id;
};

const post = async (author: number) => {
  const [row] = await rows<{ id: string; published_at: Date }>(
    db.pool,
    'INSERT INTO posts (author_id) VALUES ($1) RETURNING id, published_at',
    [author],
  );
  return row!;
};

const photo = (owner: number, postId: string, position: number) =>
  db.pool.query(
    `INSERT INTO photos (owner_id, purpose, post_id, position, original_key)
     VALUES ($1, 'post', $2, $3, 'k')`,
    [owner, postId, position],
  );

describe('schema constraints', () => {
  it('gives time-ordered post ids that agree with published_at', async () => {
    const author = await user();
    const before = Date.now();
    const first = await post(author);
    const second = await post(author);
    expect(BigInt(second.id) > BigInt(first.id)).toBe(true);
    expect(first.published_at.getTime()).toBe(postIdTimeMs(BigInt(first.id)));
    expect(Math.abs(first.published_at.getTime() - before)).toBeLessThan(5_000);
  });

  it('allows at most 4 photos on a post, also under a parallel race', async () => {
    const author = await user();
    const { id } = await post(author);
    expect(await rejection(photo(author, id, 4))).toBe(CHECK_VIOLATION);
    const results = await Promise.all(
      Array.from({ length: 12 }, (_, i) => rejection(photo(author, id, i % 4))),
    );
    expect(results.filter((r) => r === 'accepted')).toHaveLength(4);
    expect(results.filter((r) => r === UNIQUE_VIOLATION)).toHaveLength(8);
  });

  it('keeps one like per person under a parallel race', async () => {
    const author = await user();
    const { id } = await post(author);
    await Promise.all(
      Array.from({ length: 10 }, () =>
        db.pool.query(
          'INSERT INTO likes (post_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
          [id, author],
        ),
      ),
    );
    expect(await rows(db.pool, 'SELECT 1 FROM likes WHERE post_id = $1', [id])).toHaveLength(1);
  });

  it.each(['like_count', 'comment_count'])('never lets %s go negative', async (column) => {
    const { id } = await post(await user());
    await db.pool.query('INSERT INTO post_counters (post_id) VALUES ($1)', [id]);
    const update = `UPDATE post_counters SET ${column} = ${column} - 1 WHERE post_id = $1`;
    expect(await rejection(db.pool.query(update, [id]))).toBe(CHECK_VIOLATION);
  });

  it('rejects following or blocking oneself', async () => {
    const id = await user();
    for (const table of ['follows (follower_id, followee_id)', 'blocks (blocker_id, blocked_id)']) {
      const insert = `INSERT INTO ${table} VALUES ($1, $1)`;
      expect(await rejection(db.pool.query(insert, [id]))).toBe(CHECK_VIOLATION);
    }
  });

  it('reports a counter that drifted from the tables', async () => {
    const author = await user();
    const { id } = await post(author);
    await db.pool.query('INSERT INTO post_counters (post_id, like_count) VALUES ($1, 3)', [id]);
    expect(await counterMismatches(db.pool)).toContainEqual({
      kind: 'likes',
      id,
      stored: 3,
      actual: 0,
    });
  });
});

describe('SQL visibility predicate', () => {
  const bools = [false, true] as const;
  const cases = bools.flatMap((isPrivate) =>
    bools.flatMap((follows) =>
      (['none', 'viewer', 'author'] as const).map((blocker) => ({ isPrivate, follows, blocker })),
    ),
  );

  const ask = async (viewer: number, author: number) => {
    const [row] = await rows<{ posts: boolean; profile: boolean }>(
      db.pool,
      `SELECT ${canSeePostsSql('$1::int', 'u.id', 'u.is_private')} AS posts,
              ${canSeeProfileSql('$1::int', 'u.id')} AS profile
       FROM users u WHERE u.id = $2`,
      [viewer, author],
    );
    return row!;
  };

  it.each(cases)('equals the shared rule for %o', async ({ isPrivate, follows, blocker }) => {
    const [viewer, author] = [await user(), await user(isPrivate)];
    if (follows) {
      await db.pool.query('INSERT INTO follows VALUES ($1, $2)', [viewer, author]);
    }
    if (blocker !== 'none') {
      const pair = blocker === 'viewer' ? [viewer, author] : [author, viewer];
      await db.pool.query('INSERT INTO blocks VALUES ($1, $2)', pair);
    }
    const relation = {
      isSelf: false,
      authorIsPrivate: isPrivate,
      viewerFollowsAuthor: follows,
      blocked: blocker !== 'none',
    };
    expect(await ask(viewer, author)).toEqual({
      posts: canSeePosts(relation),
      profile: canSeeProfile(relation),
    });
  });

  it('always shows a private person their own posts', async () => {
    const me = await user(true);
    expect(await ask(me, me)).toEqual({ posts: true, profile: true });
  });
});

describe('counter folding', () => {
  const liked = async (count: number) => {
    const author = await user();
    const { id } = await post(author);
    await db.pool.query('INSERT INTO post_counters (post_id) VALUES ($1)', [id]);
    for (let i = 0; i < count; i += 1) {
      await db.pool.query('INSERT INTO likes (post_id, user_id) VALUES ($1, $2)', [
        id,
        await user(),
      ]);
      await db.pool.query('INSERT INTO counter_deltas (post_id, likes) VALUES ($1, 1)', [id]);
    }
    return id;
  };
  const shown = async (id: string) =>
    (await rows<{ n: number }>(db.pool, `SELECT ${likeCountSql('$1::bigint')} AS n`, [id]))[0]!.n;
  const mine = async (id: string) => (await counterMismatches(db.pool)).filter((m) => m.id === id);

  it('shows the same number before, during and after folding, whoever folds', async () => {
    const id = await liked(5);
    expect(await shown(id)).toBe(5);
    const [during] = await Promise.all([
      shown(id),
      foldCounterDeltas(db.pool),
      foldCounterDeltas(db.pool),
      foldCounterDeltas(db.pool),
    ]);
    expect(during).toBe(5);
    expect(await shown(id)).toBe(5);
    expect(await rows(db.pool, 'SELECT 1 FROM counter_deltas WHERE post_id = $1', [id])).toEqual(
      [],
    );
    expect(await mine(id)).toEqual([]);
  });

  it('repairs a counter that drifted', async () => {
    const id = await liked(2);
    await db.pool.query('UPDATE post_counters SET comment_count = 9 WHERE post_id = $1', [id]);
    await db.pool.query('INSERT INTO counter_deltas (post_id, likes) VALUES ($1, 40)', [id]);
    expect(await mine(id)).toHaveLength(2);
    await reconcileCounters(db.pool);
    expect(await mine(id)).toEqual([]);
    expect(await shown(id)).toBe(2);
  });
});
