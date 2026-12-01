import { rows } from '@app/db';
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actor, actors } from '../attacker/actors';
import { startApp, type TestApp } from '../attacker/app';
import { addFollowers, jobsDone } from '../attacker/outbox';
import { feedIds, NO_LIMITS, publish } from '../attacker/posts';
import { workerFarm } from '../attacker/worker';

let app: TestApp;
let farm: ReturnType<typeof workerFarm>;
beforeAll(async () => {
  app = await startApp(NO_LIMITS);
  farm = workerFarm(app, { FANOUT_CHUNK: '7' });
  await farm.start();
  await farm.start();
});
afterAll(async () => {
  await farm.stopAll();
  await app.close();
});

const entries = async (postId: string) => {
  const [row] = await rows<{ n: number }>(
    app.db.pool,
    'SELECT count(*)::int AS n FROM feed_entries WHERE post_id = $1',
    [postId],
  );
  return row!.n;
};

const status = async (postId: string) =>
  (await app.db.prisma.posts.findUnique({ where: { id: BigInt(postId) } }))?.fanout;

describe('fan-out', () => {
  it('gives every follower the post exactly once, in several chunks', async () => {
    const author = await actor(app);
    await addFollowers(app, author.id, 50, `f_${randomBytes(4).toString('hex')}_`);
    const id = await publish(author);
    await jobsDone(app);
    expect(await entries(id)).toBe(51);
    expect(await status(id)).toBe('pushed');
  });

  it('job run twice → one row', async () => {
    const [author, fan] = await actors(app, 2);
    await fan!.put(`/api/users/${author!.id}/follow`);
    const id = await publish(author!);
    await jobsDone(app);
    // The same job again, as after a lost acknowledgement, and a second job for the same post.
    await app.db.pool.query(`UPDATE posts SET fanout = 'pending' WHERE id = $1`, [id]);
    await app.db.pool.query(
      `UPDATE outbox SET done_at = NULL, dispatched_at = NULL WHERE dedupe_key = $1`,
      [`fanout:${id}`],
    );
    await app.db.pool.query(
      `INSERT INTO outbox (kind, dedupe_key, payload)
       VALUES ('fanout', $1, jsonb_build_object('postId', $2::text))`,
      [`again:${id}`, id],
    );
    await jobsDone(app);
    expect(await entries(id)).toBe(2);
    expect(await feedIds(fan!)).toEqual([id]);
  });

  it('brings older posts to a new follower and removes them after unfollow', async () => {
    const [author, fan] = await actors(app, 2);
    const posted: string[] = [];
    for (let i = 0; i < 105; i += 1) posted.push(await publish(author!, `p${i}`));
    await jobsDone(app);
    await fan!.put(`/api/users/${author!.id}/follow`);
    const mine = async () =>
      (await rows(app.db.pool, 'SELECT 1 FROM feed_entries WHERE user_id = $1', [fan!.id])).length;
    // The newest 100 arrive with the follow itself, the rest by job.
    expect(await mine()).toBeGreaterThanOrEqual(100);
    await jobsDone(app);
    expect(await mine()).toBe(105);
    await fan!.del(`/api/users/${author!.id}/follow`);
    await jobsDone(app);
    expect(await mine()).toBe(0);
  });

  it('removes the entries of a deleted post', async () => {
    const [author, fan] = await actors(app, 2);
    await fan!.put(`/api/users/${author!.id}/follow`);
    const id = await publish(author!);
    await jobsDone(app);
    await author!.del(`/api/posts/${id}`);
    await jobsDone(app);
    expect(await entries(id)).toBe(0);
  });
});
