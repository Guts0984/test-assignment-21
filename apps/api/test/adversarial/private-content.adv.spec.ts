import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actor, type Actor } from '../attacker/actors';
import { startApp, type TestApp } from '../attacker/app';
import { feedIds, NO_LIMITS, publish } from '../attacker/posts';

let app: TestApp;
let owner: Actor;
let follower: Actor;
let intruder: Actor;
let secret: string;

beforeAll(async () => {
  app = await startApp(NO_LIMITS);
  owner = await actor(app, { private: true });
  follower = await actor(app);
  intruder = await actor(app);
  await follower.put(`/api/users/${owner.id}/follow`);
  await owner.post(`/api/me/follow-requests/${follower.id}/accept`);
  secret = await publish(owner, 'for followers only');
  await follower.post(`/api/posts/${secret}/comments`, { text: 'inside' });
});
afterAll(() => app.close());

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
    expect((await intruder.post('/api/feed/visible', { ids: [secret] })).body.ids).toEqual([]);
    const found = await intruder.get(`/api/search/users?q=${owner.username}`);
    expect(JSON.stringify(found.body)).not.toContain('followers only');
  });

  it('stays closed after a follow request that nobody accepted', async () => {
    await intruder.put(`/api/users/${owner.id}/follow`);
    expect((await intruder.get(`/api/posts/${secret}`)).status).toBe(404);
    await intruder.del(`/api/users/${owner.id}/follow`);
  });
});
