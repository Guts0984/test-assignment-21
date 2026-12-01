import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actors } from '../attacker/actors';
import { startApp, type TestApp } from '../attacker/app';

let app: TestApp;
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());

describe('profile', () => {
  it('updates name and bio, leaving the rest alone', async () => {
    const [me, other] = await actors(app, 2);
    const reply = await me!.patch('/api/me/profile', { name: '  Anna  ', bio: 'Hello 👋' });
    expect(reply.body).toMatchObject({ name: 'Anna', bio: 'Hello 👋', isPrivate: false });
    expect((await other!.get(`/api/users/${me!.username}`)).body).toMatchObject({
      name: 'Anna',
      bio: 'Hello 👋',
      isSelf: false,
      followState: 'none',
    });
    await me!.patch('/api/me/profile', { bio: '' });
    expect((await me!.get(`/api/users/${me!.username}`)).body).toMatchObject({
      name: 'Anna',
      bio: '',
      isSelf: true,
    });
  });

  it.each([
    [{}],
    [{ name: '   ' }],
    [{ name: 'x'.repeat(61) }],
    [{ bio: 'x'.repeat(301) }],
    [{ name: 'a\u0000b' }],
    [{ name: '\ud800' }],
    [{ isPrivate: 'yes' }],
    [{ username: 'newname' }],
    [{ followerCount: 1_000_000 }],
  ])('rejects %j with a field-level error', async (body) => {
    const [me] = await actors(app, 1);
    const reply = await me!.patch('/api/me/profile', body);
    expect(reply.status).toBe(400);
    expect(reply.body.error.code).toBe('VALIDATION_FAILED');
    expect((await me!.get('/api/auth/me')).body.name).toBe(me!.name);
  });

  it('hides a profile across a block, both ways', async () => {
    const [a, b] = await actors(app, 2);
    await a!.put(`/api/users/${b!.id}/block`);
    expect((await b!.get(`/api/users/${a!.username}`)).status).toBe(404);
    expect((await a!.get(`/api/users/${b!.username}`)).status).toBe(404);
    expect((await a!.get('/api/me/blocks')).body.items).toEqual([
      expect.objectContaining({ id: b!.id }),
    ]);
    await a!.del(`/api/users/${b!.id}/block`);
    expect((await b!.get(`/api/users/${a!.username}`)).status).toBe(200);
  });
});
