import { rows } from '@app/db';
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actor, actors } from '../attacker/actors';
import { startApp, type TestApp } from '../attacker/app';
import { addFollowers, jobsDone } from '../attacker/outbox';
import { feedIds, NO_LIMITS, publish } from '../attacker/posts';
import { pollUntil } from '../attacker/race';
import { workerFarm } from '../attacker/worker';

const FOLLOWERS = 5_000;
let app: TestApp;
let farm: ReturnType<typeof workerFarm>;
beforeAll(async () => {
  app = await startApp(NO_LIMITS);
  // Small chunks make "mid-way" easy to hit.
  farm = workerFarm(app, { FANOUT_CHUNK: '50' });
});
afterAll(async () => {
  await farm.stopAll();
  await app.close();
});

const delivered = async (postId: string) => {
  const [row] = await rows<{ n: number; distinct: number; status: string }>(
    app.db.pool,
    `SELECT count(*)::int AS n, count(DISTINCT user_id)::int AS distinct,
            (SELECT fanout FROM posts WHERE id = $1) AS status
     FROM feed_entries WHERE post_id = $1`,
    [postId],
  );
  return row!;
};

describe('kill -9 of the worker in the middle of a fan-out', () => {
  it('ends with each follower having the post exactly once, leavers not seeing it', async () => {
    const author = await actor(app);
    const leavers = await actors(app, 5);
    await addFollowers(app, author.id, FOLLOWERS, `k_${randomBytes(4).toString('hex')}_`);
    for (const leaver of leavers) await leaver.put(`/api/users/${author.id}/follow`);
    const postId = await publish(author, 'to many');

    for (let kill = 0; kill < 3; kill += 1) {
      const before = (await delivered(postId)).n;
      const worker = await farm.start();
      await pollUntil(
        async () => (await delivered(postId)).n > before + 200,
        20_000,
        'fan-out progressing',
      );
      await farm.kill9(worker);
      expect((await delivered(postId)).status).toBe('pending');
    }
    // Leaving while the distribution is half done.
    for (const leaver of leavers) await leaver.del(`/api/users/${author.id}/follow`);
    await farm.start();
    await jobsDone(app, 60_000);

    const end = await delivered(postId);
    expect(end.status).toBe('pushed');
    const [missing] = await rows<{ n: number }>(
      app.db.pool,
      `SELECT count(*)::int AS n FROM follows f
       WHERE f.followee_id = $2 AND NOT EXISTS (
         SELECT 1 FROM feed_entries e WHERE e.post_id = $1 AND e.user_id = f.follower_id)`,
      [postId, author.id],
    );
    expect(missing!.n).toBe(0);
    expect(end.n).toBe(end.distinct);
    for (const leaver of leavers) expect(await feedIds(leaver)).toEqual([]);
  }, 120_000);
});
