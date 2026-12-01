import { rows } from '@app/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { feedIds } from '../attacker/posts';
import { pollUntil } from '../attacker/race';
import { stack, type Stack } from './harness';

const FOLLOWERS = 50_000;
let s: Stack;
beforeAll(async () => {
  s = stack();
  await s.healthy();
  await s.jobsDone();
});
afterAll(async () => {
  for (const name of await s.containers('worker')) await s.docker('start', name);
  await s.close();
});

describe('kill -9 of the workers in the middle of a fan-out to 50,000 followers', () => {
  it('every follower has the post exactly once; those who left do not see it', async () => {
    const author = await s.person();
    const crowd = await s.crowd(FOLLOWERS);
    await s.follow(crowd, [author]);
    const leavers = crowd.slice(-5);
    const reply = await author.post('/api/posts', { text: 'to fifty thousand' });
    const postId = reply.body.id as string;
    const state = async () => {
      const [row] = await rows<{ n: number; distinct: number; status: string }>(
        s.db.pool,
        `SELECT count(*)::int AS n, count(DISTINCT user_id)::int AS distinct,
                (SELECT fanout FROM posts WHERE id = $1) AS status
         FROM feed_entries WHERE post_id = $1`,
        [postId],
      );
      return row!;
    };
    await pollUntil(async () => (await state()).n > 5_000, 30_000, 'fan-out started');
    const workers = await s.containers('worker');
    await Promise.all(workers.map((name) => s.docker('kill', '--signal', 'KILL', name)));
    const interrupted = await state();
    expect(interrupted.status, 'the kill must land mid-way').toBe('pending');
    // Leaving while half the followers have the post.
    for (const leaver of leavers) await leaver.del(`/api/users/${author.id}/follow`);
    // Even half distributed, a follower reads it.
    expect(await feedIds(crowd[FOLLOWERS - 10]!)).toContain(postId);
    await Promise.all(workers.map((name) => s.docker('start', name)));
    await s.jobsDone(120_000);

    const end = await state();
    expect(end.status).toBe('pushed');
    expect(end.n).toBe(end.distinct);
    const [missing] = await rows<{ n: number }>(
      s.db.pool,
      `SELECT count(*)::int AS n FROM follows f WHERE f.followee_id = $2 AND NOT EXISTS (
         SELECT 1 FROM feed_entries e WHERE e.post_id = $1 AND e.user_id = f.follower_id)`,
      [postId, author.id],
    );
    expect(missing!.n).toBe(0);
    for (const leaver of leavers) expect(await feedIds(leaver)).toEqual([]);
    expect(await feedIds(crowd[0]!)).toEqual([postId]);
  });
});
