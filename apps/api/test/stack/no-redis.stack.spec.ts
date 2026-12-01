import { counterMismatches } from '@app/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pollUntil } from '../attacker/race';
import { stack, type Stack } from './harness';

let s: Stack;
let redis: string;
beforeAll(async () => {
  s = stack();
  await s.healthy();
  [redis] = (await s.containers('redis')) as [string];
});
afterAll(async () => {
  await s.docker('start', redis);
  await s.close();
});

describe('Redis flushed and stopped under load', () => {
  it('no error and no wrong answer; jobs are delivered; everything recovers', async () => {
    const author = await s.person({ private: true });
    const [fan, stranger, ...likers] = await s.crowd(42);
    await s.follow([fan!, ...likers], [author]);
    const postId = (await author.post('/api/posts', { text: 'secret' })).body.id as string;
    await s.jobsDone();

    const wrong: string[] = [];
    const total = 2_000;
    let next = 0;
    await Promise.all(
      Array.from({ length: 20 }, async () => {
        for (;;) {
          const i = next++;
          if (i >= total) return;
          if (i === 300) await s.docker('exec', redis, 'redis-cli', 'FLUSHALL');
          if (i === 600) await s.docker('stop', redis);
          if (i === 1500) await s.docker('start', redis);
          const liker = likers[i % likers.length]!;
          if (i % 4 === 3) {
            const reply = await stranger!.get(`/api/posts/${postId}`);
            if (reply.status !== 404) wrong.push(`stranger ${reply.status}`);
          } else if (i % 4 === 2) {
            const reply = await fan!.get('/api/feed');
            const ids = (reply.body.items ?? []).map((p: { id: string }) => p.id);
            if (reply.status !== 200 || ids.join() !== postId) wrong.push(`feed ${reply.status}`);
          } else {
            const reply = await liker[i % 8 < 4 ? 'put' : 'del'](`/api/posts/${postId}/like`);
            if (![200, 429].includes(reply.status)) wrong.push(`like ${reply.status}`);
          }
        }
      }),
    );
    expect(wrong).toEqual([]);
    await s.docker('stop', redis);
    const during = (await author.post('/api/posts', { text: 'while down' })).body.id as string;
    expect((await fan!.get('/api/feed')).body.items.map((p: { id: string }) => p.id)).toEqual([
      during,
      postId,
    ]);
    await s.jobsDone();
    await s.docker('start', redis);
    await pollUntil(
      async () => (await s.docker('exec', redis, 'redis-cli', 'DBSIZE')).stdout.trim() !== '0',
      30_000,
      'redis in use again',
    );
    await s.jobsDone();
    expect(await counterMismatches(s.db.pool)).toEqual([]);
  });
});
