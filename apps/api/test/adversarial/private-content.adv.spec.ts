import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actor, type Actor } from '../attacker/actors';
import { startApp, type TestApp } from '../attacker/app';
import { jpeg, processed } from '../attacker/images';
import { feedIds, NO_LIMITS, publish } from '../attacker/posts';
import { pollUntil } from '../attacker/race';
import { workerFarm } from '../attacker/worker';

let app: TestApp;
let owner: Actor;
let follower: Actor;
let intruder: Actor;
let secret: string;
let photoId: string;
let farm: ReturnType<typeof workerFarm>;

beforeAll(async () => {
  app = await startApp(NO_LIMITS);
  owner = await actor(app, { private: true });
  follower = await actor(app);
  intruder = await actor(app);
  await follower.put(`/api/users/${owner.id}/follow`);
  await owner.post(`/api/me/follow-requests/${follower.id}/accept`);
  farm = workerFarm(app);
  await farm.start();
  photoId = (await processed(owner, await jpeg())).id;
  secret = await publish(owner, 'for followers only', [photoId]);
  await follower.post(`/api/posts/${secret}/comments`, { text: 'inside' });
});
afterAll(async () => {
  await farm.stopAll();
  await app.close();
});

describe('a private post, attacked by a stranger', () => {
  it('is refused by id, comments and likes exactly like a post that never existed', async () => {
    const attempts = (id: string) =>
      Promise.all([
        intruder.get(`/api/posts/${id}`),
        intruder.get(`/api/posts/${id}/comments`),
        intruder.post(`/api/posts/${id}/comments`, { text: 'x' }),
        intruder.put(`/api/posts/${id}/like`),
        intruder.del(`/api/posts/${id}/like`),
        intruder.del(`/api/posts/${id}`),
      ]);
    const real = await attempts(secret);
    const never = await attempts('424242');
    expect(real.map((r) => r.status)).toEqual([404, 404, 404, 404, 404, 404]);
    expect(real.map((r) => r.body)).toEqual(never.map((r) => r.body));
    expect((await owner.get(`/api/posts/${secret}`)).body).toMatchObject({
      likeCount: 0,
      commentCount: 1,
    });
  });

  it('leaks through no list', async () => {
    expect(await feedIds(intruder)).not.toContain(secret);
    expect((await intruder.get(`/api/users/${owner.username}/posts`)).body.items).toEqual([]);
    expect((await intruder.get(`/api/feed/new?since=1`)).body.items).toEqual([]);
    expect((await intruder.post('/api/posts-state', { ids: [secret] })).body.items).toEqual([]);
    const found = await intruder.get(`/api/search/users?q=${owner.username}`);
    expect(JSON.stringify(found.body)).not.toContain('followers only');
  });

  it('stays closed after a follow request that nobody accepted', async () => {
    await intruder.put(`/api/users/${owner.id}/follow`);
    expect((await intruder.get(`/api/posts/${secret}`)).status).toBe(404);
    await intruder.del(`/api/users/${owner.id}/follow`);
  });

  it('photo by direct link: follower yes, stranger and anonymous no', async () => {
    for (const size of [360, 720, 1280]) {
      const path = `/api/media/photos/${photoId}/${size}`;
      expect((await follower.get(path)).status).toBe(200);
      expect((await intruder.get(path)).status).toBe(404);
      const anonymous = await intruder.send('GET', path, { headers: { cookie: '' } });
      expect(anonymous.status).toBe(401);
    }
  });

  it('foreign export link is useless: without the owner session it opens nothing', async () => {
    await owner.post('/api/exports');
    const url = await pollUntil(
      async () =>
        ((await owner.get('/api/exports')).body.items[0]?.downloadUrl as string | null) ??
        undefined,
      30_000,
      'export',
    );
    expect((await owner.get(url)).status).toBe(200);
    expect((await intruder.get(url)).status).toBe(404);
    expect((await follower.get(url)).status).toBe(404);
    expect((await intruder.get('/api/exports')).body.items).toEqual([]);
    // Re-signing for oneself needs the server secret.
    const forged = url.replace(/signature=.*/, `signature=${'A'.repeat(43)}`);
    expect((await owner.get(forged)).status).toBe(404);
  });
});
