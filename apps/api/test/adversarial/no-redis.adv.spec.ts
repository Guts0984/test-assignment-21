import { counterMismatches, rows } from '@app/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actor, actors } from '../attacker/actors';
import { startApp, type TestApp } from '../attacker/app';
import { jobsDone } from '../attacker/outbox';
import { feedIds, NO_LIMITS, publish, scrollAll } from '../attacker/posts';
import { burst, pollUntil } from '../attacker/race';
import { redisProxy } from '../attacker/redis-proxy';
import { workerFarm } from '../attacker/worker';

let app: TestApp;
let proxy: Awaited<ReturnType<typeof redisProxy>>;
let farm: ReturnType<typeof workerFarm>;
beforeAll(async () => {
  proxy = await redisProxy();
  app = await startApp({ ...NO_LIMITS, REDIS_URL: proxy.url });
  await app.redis.ready();
  farm = workerFarm(app);
  await farm.start();
});
afterAll(async () => {
  await farm.stopAll();
  await app.close();
  await proxy.stop();
});

const redisBack = async () => {
  await proxy.start();
  await pollUntil(async () => app.redis.client.status === 'ready', 5_000, 'redis ready');
};

const entriesOf = async (postId: string) =>
  (await rows(app.db.pool, 'SELECT 1 FROM feed_entries WHERE post_id = $1', [postId])).length;

describe('without Redis', () => {
  it('stopping Redis in the middle of reads and likes causes no error and no wrong answer', async () => {
    const author = await actor(app, { private: true });
    const [fan, stranger, ...likers] = await actors(app, 7);
    for (const person of [fan!, ...likers]) {
      await person.put(`/api/users/${author.id}/follow`);
      await author.post(`/api/me/follow-requests/${person.id}/accept`);
    }
    const postId = await publish(author, 'private');
    const traffic = burst(200, async (i) => {
      if (i === 60) await proxy.stop();
      const liker = likers[i % likers.length]!;
      if (i % 4 === 0) return liker.put(`/api/posts/${postId}/like`);
      if (i % 4 === 1) return liker.del(`/api/posts/${postId}/like`);
      if (i % 4 === 2) return fan!.get('/api/feed');
      return stranger!.get(`/api/posts/${postId}`);
    });
    const replies = await traffic;
    for (const [i, reply] of replies.entries()) {
      if (i % 4 === 3) expect(reply.status).toBe(404);
      else expect(reply.status, JSON.stringify(reply.body)).toBe(200);
      if (i % 4 === 2) {
        expect(reply.body.items.map((p: { id: string }) => p.id)).toEqual([postId]);
      }
    }
    expect(await counterMismatches(app.db.pool)).toEqual([]);
    expect(await feedIds(stranger!)).toEqual([]);
    await redisBack();
  });

  it('delivers fan-out and notifications straight from Postgres while Redis is down', async () => {
    const [author, fan] = await actors(app, 2);
    await fan!.put(`/api/users/${author!.id}/follow`);
    await jobsDone(app);
    await proxy.stop();
    const postId = await publish(author!);
    expect(await feedIds(fan!)).toEqual([postId]);
    await fan!.put(`/api/posts/${postId}/like`);
    await jobsDone(app);
    expect(await entriesOf(postId)).toBe(2);
    const inbox = (await author!.get('/api/notifications')).body.items;
    expect(inbox.map((n: { type: string }) => n.type)).toContain('like');
    await redisBack();
  });

  it('pages the whole feed without Redis', async () => {
    const [author, fan] = await actors(app, 2);
    await fan!.put(`/api/users/${author!.id}/follow`);
    const posted: string[] = [];
    for (let i = 0; i < 12; i += 1) posted.push(await publish(author!, `p${i}`));
    await proxy.stop();
    expect(await scrollAll(fan!, '/api/feed', 5, () => publish(author!, 'new'))).toEqual(
      posted.toReversed(),
    );
    await redisBack();
  });

  it('loses no job to FLUSHALL', async () => {
    const [author, fan] = await actors(app, 2);
    await fan!.put(`/api/users/${author!.id}/follow`);
    await farm.stopAll();
    const ids: string[] = [];
    for (let i = 0; i < 10; i += 1) ids.push(await publish(author!, `f${i}`));
    // The jobs are queued in Redis, nobody has taken them, and now they are wiped.
    await app.redis.client.flushall();
    await farm.start();
    await jobsDone(app);
    for (const id of ids) expect(await entriesOf(id)).toBe(2);
  });
});
