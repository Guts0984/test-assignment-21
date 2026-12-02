import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actor, actors, type Actor } from '../attacker/actors';
import { startApp, type TestApp } from '../attacker/app';
import { jpeg, processed } from '../attacker/images';
import { NO_LIMITS, publish } from '../attacker/posts';
import { pollUntil } from '../attacker/race';
import { workerFarm } from '../attacker/worker';
import { lines, unzip } from '../attacker/zip';

let app: TestApp;
let farm: ReturnType<typeof workerFarm>;
let worker: Awaited<ReturnType<ReturnType<typeof workerFarm>['start']>>;
beforeAll(async () => {
  app = await startApp({ ...NO_LIMITS, RL_EXPORTS_MAX: '100' });
  farm = workerFarm(app);
  worker = await farm.start();
});
afterAll(async () => {
  await farm.stopAll();
  await app.close();
});

const ready = (who: Actor, timeoutMs = 60_000) =>
  pollUntil(
    async () => {
      const [latest] = (await who.get('/api/exports')).body.items;
      if (latest?.status === 'failed') throw new Error('export failed');
      return latest?.status === 'ready'
        ? (latest as { id: string; downloadUrl: string; sizeBytes: number })
        : undefined;
    },
    timeoutMs,
    'export ready',
  );

describe('export', () => {
  it('zip holds every own row and photo, nothing foreign', async () => {
    const [me, friend] = await actors(app, 2);
    const original = await jpeg(900, 600);
    const photo = await processed(me!, original);
    const mine = [await publish(me!, 'first', [photo.id]), await publish(me!, 'second')];
    const deleted = await publish(me!, 'deleted-text');
    await me!.del(`/api/posts/${deleted}`);
    const theirs = await publish(friend!, 'FOREIGN-CONTENT');
    await friend!.post(`/api/posts/${theirs}/comments`, { text: 'FOREIGN-COMMENT' });
    await me!.post(`/api/posts/${theirs}/comments`, { text: 'my comment' });
    await me!.put(`/api/posts/${theirs}/like`);

    expect((await me!.post('/api/exports')).status).toBe(202);
    const done = await ready(me!);
    const reply = await me!.get(done.downloadUrl);
    expect(reply.status).toBe(200);
    expect(reply.headers['content-type']).toBe('application/zip');
    expect(reply.bytes).toHaveLength(done.sizeBytes);
    const files = await unzip(reply.bytes);
    expect([...files.keys()].sort()).toEqual(
      [
        'comments.jsonl',
        'likes.jsonl',
        `photos/${photo.id}.jpg`,
        'posts.jsonl',
        'profile.json',
      ].sort(),
    );
    expect(lines(files.get('posts.jsonl')).map((p) => p['id'])).toEqual(mine);
    expect(lines(files.get('comments.jsonl'))).toEqual([
      expect.objectContaining({ postId: theirs, text: 'my comment' }),
    ]);
    expect(lines(files.get('likes.jsonl'))).toEqual([
      { postId: theirs, likedAt: expect.any(String) },
    ]);
    expect(files.get(`photos/${photo.id}.jpg`)?.equals(original)).toBe(true);
    const everything = [...files.values()].map((f) => f.toString()).join();
    expect(everything).not.toMatch(/FOREIGN|deleted-text|argon2/);
    expect(JSON.parse(files.get('profile.json')!.toString()).email).toBe(me!.email);
  });

  it('keeps one active export however many requests race', async () => {
    const me = await actor(app);
    await farm.stopAll();
    const replies = await Promise.all(Array.from({ length: 8 }, () => me.post('/api/exports')));
    expect(new Set(replies.map((r) => r.body.id)).size).toBe(1);
    expect(await app.db.prisma.exports.count({ where: { user_id: me.id } })).toBe(1);
    worker = await farm.start();
    await ready(me);
  });

  it('expired link refused, and so is an expired archive', async () => {
    const me = await actor(app);
    await me.post('/api/exports');
    const done = await ready(me);
    const url = new URL(done.downloadUrl, 'http://x');
    url.searchParams.set('expires', '1');
    expect((await me.get(`${url.pathname}${url.search}`)).status).toBe(404);
    await app.db.pool.query(
      `UPDATE exports SET expires_at = clock_timestamp() - interval '1 second' WHERE id = $1`,
      [done.id],
    );
    expect((await me.get(done.downloadUrl)).status).toBe(404);
    expect((await me.get('/api/exports')).body.items[0].downloadUrl).toBeNull();
  });

  it('RSS bounded on 20k posts', async () => {
    const me = await actor(app);
    await app.db.pool.query(
      `INSERT INTO posts (author_id, text, fanout)
       SELECT $1, repeat('long post text ', 100), 'pushed' FROM generate_series(1, 20000)`,
      [me.id],
    );
    await farm.stopAll();
    worker = await farm.start();
    const peakKb = () =>
      Number(/VmHWM:\s+(\d+) kB/.exec(readFileSync(`/proc/${worker.pid}/status`, 'utf8'))?.[1]);
    await me.post('/api/exports');
    const done = await ready(me);
    const peak = peakKb() / 1024;
    expect(peak).toBeLessThan(200);
    const files = await unzip((await me.get(done.downloadUrl)).bytes);
    expect(lines(files.get('posts.jsonl'))).toHaveLength(20_000);
  }, 90_000);
});
