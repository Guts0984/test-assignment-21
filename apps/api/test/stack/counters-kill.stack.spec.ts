import { counterMismatches } from '@app/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { stack, type Stack } from './harness';

let s: Stack;
beforeAll(async () => {
  s = stack();
  await s.healthy();
});
afterAll(async () => {
  for (const service of ['api', 'worker']) {
    for (const name of await s.containers(service)) await s.docker('start', name);
  }
  await s.healthy();
  await s.close();
});

describe('counters through kill -9 of an api copy and a worker', () => {
  it('likes, comments and follows equal a recount afterwards, never negative', async () => {
    const people = await s.crowd(60);
    const posts: string[] = [];
    for (const author of people.slice(0, 3)) {
      posts.push((await author.post('/api/posts', { text: 'hot' })).body.id as string);
    }
    const [apiCopy] = await s.containers('api');
    const [worker] = await s.containers('worker');
    const total = 3_000;
    const statuses = new Map<string, number>();
    let next = 0;
    const one = async (i: number) => {
      const who = people[i % 60]!;
      const other = people[(i * 7 + 1) % 60]!;
      const post = posts[i % 3]!;
      const kind = ['like', 'unlike', 'like', 'comment', 'follow', 'unfollow'][
        (i + Math.floor(i / 60)) % 6
      ]!;
      const call = {
        like: () => who.put(`/api/posts/${post}/like`),
        unlike: () => who.del(`/api/posts/${post}/like`),
        comment: () => who.post(`/api/posts/${post}/comments`, { text: 'c' }),
        follow: () => who.put(`/api/users/${other.id}/follow`),
        unfollow: () => who.del(`/api/users/${other.id}/follow`),
      }[kind as 'like'];
      const reply = await call().catch(() => ({ status: 0 }));
      const key = `${kind} ${reply.status}`;
      statuses.set(key, (statuses.get(key) ?? 0) + 1);
    };
    await Promise.all(
      Array.from({ length: 40 }, async () => {
        for (;;) {
          const i = next++;
          if (i >= total) return;
          if (i === 600) await s.docker('kill', '--signal', 'KILL', apiCopy!);
          if (i === 900) await s.docker('kill', '--signal', 'KILL', worker!);
          if (i === 1800) await s.docker('start', apiCopy!, worker!);
          await one(i);
        }
      }),
    );
    await s.jobsDone(90_000);
    expect(await counterMismatches(s.db.pool)).toEqual([]);
    // Idempotent writes survive a dead copy: the proxy repeats them on another one.
    const failedWrites = [...statuses].filter(
      ([key]) => /^(like|unlike|follow|unfollow) /.test(key) && !/ (200|429|400)$/.test(key),
    );
    expect(failedWrites).toEqual([]);
    expect([...statuses.keys()].some((key) => key === 'like 200')).toBe(true);
  });
});
