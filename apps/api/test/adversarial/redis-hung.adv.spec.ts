import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actors, type Actor } from '../attacker/actors';
import { startApp, type TestApp } from '../attacker/app';
import { publish } from '../attacker/posts';
import { pollUntil } from '../attacker/race';
import { redisProxy } from '../attacker/redis-proxy';

let app: TestApp;
let redis: Awaited<ReturnType<typeof redisProxy>>;
let author: Actor;
let liker: Actor;
beforeAll(async () => {
  redis = await redisProxy();
  app = await startApp({ REDIS_URL: redis.url, RL_POSTS_MAX: '1000' });
  [author, liker] = (await actors(app, 2)) as [Actor, Actor];
});
afterAll(async () => {
  redis.resume();
  await app.close();
  await redis.stop();
});

/** Total of all counters: it grows with every request the limiter counts in Redis. */
const counted = async () => {
  const raw = app.redis.client.duplicate({ keyPrefix: '', enableOfflineQueue: true });
  try {
    const keys = await raw.keys(`${app.env.REDIS_KEY_PREFIX}:rl:*`);
    const values = await Promise.all(keys.map((key) => raw.get(key)));
    return values.reduce((sum, value) => sum + Number(value ?? 0), 0);
  } finally {
    raw.disconnect();
  }
};

describe('hung Redis', () => {
  it('costs one slow request, not one per like, and the limiter returns to Redis', async () => {
    await pollUntil(async () => app.redis.client.status === 'ready', 5_000, 'redis ready');
    const postIds: string[] = [];
    for (let i = 0; i < 20; i += 1) postIds.push(await publish(author));

    redis.hang();
    const started = Date.now();
    for (const postId of postIds) {
      const reply = await liker.put(`/api/posts/${postId}/like`);
      expect(reply.status, JSON.stringify(reply.body)).toBe(200);
    }
    // Without the breaker each of the 20 would wait out the 500 ms command timeout.
    expect(Date.now() - started).toBeLessThan(3_000);

    redis.resume();
    const before = await counted();
    await pollUntil(
      async () => {
        await liker.del(`/api/posts/${postIds[0]}/like`);
        return (await counted()) > before;
      },
      10_000,
      'limiter back on Redis',
    );
  });
});
