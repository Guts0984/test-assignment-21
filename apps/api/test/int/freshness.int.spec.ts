import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actors } from '../attacker/actors';
import { startApp, type TestApp } from '../attacker/app';
import { feedIds, NO_LIMITS, publish } from '../attacker/posts';

let app: TestApp;
beforeAll(async () => {
  app = await startApp(NO_LIMITS);
});
afterAll(() => app.close());

// No worker runs in this file: freshness must not depend on one.
describe('freshness', () => {
  it('own post is in own feed and profile on the next read', async () => {
    const [me] = await actors(app, 1);
    for (let i = 0; i < 10; i += 1) {
      const id = await publish(me!);
      expect((await feedIds(me!))[0]).toBe(id);
      expect((await me!.get(`/api/users/${me!.username}/posts`)).body.items[0].id).toBe(id);
    }
  });

  it.each(['delete', 'unfollow', 'block'] as const)(
    '%s removes the post from the very next read',
    async (action) => {
      const [reader, author] = await actors(app, 2);
      await reader!.put(`/api/users/${author!.id}/follow`);
      const id = await publish(author!);
      expect(await feedIds(reader!)).toEqual([id]);
      if (action === 'delete') await author!.del(`/api/posts/${id}`);
      if (action === 'unfollow') await reader!.del(`/api/users/${author!.id}/follow`);
      if (action === 'block') await author!.put(`/api/users/${reader!.id}/block`);
      expect(await feedIds(reader!)).toEqual([]);
    },
  );

  it('closing an account keeps it from strangers on the next read', async () => {
    const [stranger, author] = await actors(app, 2);
    const id = await publish(author!);
    expect((await stranger!.get(`/api/posts/${id}`)).status).toBe(200);
    await author!.patch('/api/me/profile', { isPrivate: true });
    expect((await stranger!.get(`/api/posts/${id}`)).status).toBe(404);
    expect((await stranger!.get(`/api/users/${author!.username}/posts`)).body.items).toEqual([]);
  });
});
