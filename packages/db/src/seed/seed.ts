import { postIdAt } from '@app/shared';
import argon2 from 'argon2';
import type { Pool, PoolClient } from 'pg';
import { rebuildCounters } from '../sql/counters';
import { rows, withTx } from '../tx';
import { buildSeedPlan, seedEmail, type SeedPlan } from './plan';

export type SeedOptions = {
  readonly password: string;
  readonly argon2: { readonly memoryCost: number; readonly timeCost: number };
  readonly nowMs: number;
};

/** Inserts many rows in one statement from parallel column arrays. */
const insertColumns = (
  tx: PoolClient,
  table: string,
  columns: readonly (readonly [name: string, type: string, values: readonly unknown[]])[],
) =>
  tx.query(
    `INSERT INTO ${table} (${columns.map(([name]) => name).join(', ')})
     SELECT * FROM unnest(${columns.map(([, type], i) => `$${i + 1}::${type}[]`).join(', ')})`,
    columns.map(([, , values]) => values),
  );

const insertUsers = async (tx: PoolClient, plan: SeedPlan, hash: string) => {
  const ids: number[] = [];
  for (const user of plan.users) {
    const [row] = await rows<{ id: number }>(
      tx,
      `INSERT INTO users (email, password_hash, username, name, bio, is_private)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [user.email, hash, user.username, user.name, user.bio, user.isPrivate],
    );
    if (!row) throw new Error('user insert returned nothing');
    ids.push(row.id);
  }
  return ids;
};

const fill = async (tx: PoolClient, plan: SeedPlan, hash: string, nowMs: number) => {
  const ids = await insertUsers(tx, plan, hash);
  const id = (index: number) => ids[index];
  const pairs = (
    table: string,
    a: string,
    b: string,
    list: readonly (readonly [number, number])[],
  ) =>
    insertColumns(tx, table, [
      [a, 'int', list.map(([x]) => id(x))],
      [b, 'int', list.map(([, y]) => id(y))],
    ]);
  await pairs('blocks', 'blocker_id', 'blocked_id', plan.blocks);
  await pairs('follows', 'follower_id', 'followee_id', plan.follows);
  await pairs('follow_requests', 'follower_id', 'followee_id', plan.requests);

  const posts = plan.posts.map((post, index) => ({
    ...post,
    id: postIdAt(nowMs - post.ageMinutes * 60_000, index).toString(),
  }));
  await insertColumns(tx, 'posts', [
    ['id', 'bigint', posts.map((p) => p.id)],
    ['author_id', 'int', posts.map((p) => id(p.author))],
    ['text', 'text', posts.map((p) => p.text)],
    ['fanout', 'text', posts.map(() => 'pushed')],
  ]);
  const likes = posts.flatMap((p) => p.likers.map((user) => ({ post: p.id, user })));
  await insertColumns(tx, 'likes', [
    ['post_id', 'bigint', likes.map((l) => l.post)],
    ['user_id', 'int', likes.map((l) => id(l.user))],
  ]);
  const comments = posts.flatMap((p) => p.comments.map((c) => ({ ...c, post: p.id })));
  await insertColumns(tx, 'comments', [
    ['post_id', 'bigint', comments.map((c) => c.post)],
    ['author_id', 'int', comments.map((c) => id(c.user))],
    ['text', 'text', comments.map((c) => c.text)],
  ]);
  await tx.query(`
    INSERT INTO feed_entries (user_id, post_id, author_id)
    SELECT f.follower_id, p.id, p.author_id
    FROM posts p JOIN follows f ON f.followee_id = p.author_id
    UNION ALL SELECT author_id, id, author_id FROM posts`);
  await tx.query(`
    INSERT INTO notification_groups (recipient_id, type, group_key, post_id, last_event_at)
    SELECT p.author_id, e.type, e.post_id::text, e.post_id, max(e.created_at)
    FROM (SELECT 'like' AS type, post_id, user_id AS actor, created_at FROM likes
          UNION ALL SELECT 'comment', post_id, author_id, created_at FROM comments) e
    JOIN posts p ON p.id = e.post_id AND p.author_id <> e.actor
    GROUP BY p.author_id, e.type, e.post_id`);
  await tx.query(`
    INSERT INTO notification_groups (recipient_id, type, group_key, last_event_at)
    SELECT followee_id, 'follow', to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD'), max(created_at)
    FROM follows GROUP BY 1, 3
    UNION ALL
    SELECT followee_id, 'follow_request', 'pending', max(created_at)
    FROM follow_requests GROUP BY 1`);
  await rebuildCounters(tx);
};

/** Creates the demo data once; later runs change nothing. */
export const seed = async (pool: Pool, options: SeedOptions): Promise<'seeded' | 'skipped'> => {
  const hash = await argon2.hash(options.password, { type: argon2.argon2id, ...options.argon2 });
  return withTx(pool, async (tx) => {
    await tx.query(`SELECT pg_advisory_xact_lock(hashtextextended('seed', 0))`);
    const existing = await rows(tx, 'SELECT 1 FROM users WHERE email = $1', [seedEmail(0)]);
    if (existing.length > 0) return 'skipped';
    await fill(tx, buildSeedPlan(), hash, options.nowMs);
    return 'seeded';
  });
};
