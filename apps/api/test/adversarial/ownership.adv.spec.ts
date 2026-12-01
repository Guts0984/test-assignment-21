import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actor, actors } from '../attacker/actors';
import { startApp, type TestApp } from '../attacker/app';

let app: TestApp;
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());

describe('acting on what belongs to somebody else', () => {
  it('cannot approve or reject a request addressed to another account', async () => {
    const closed = await actor(app, { private: true });
    const [fan, mallory] = await actors(app, 2);
    await fan!.put(`/api/users/${closed.id}/follow`);
    for (const intruder of [fan!, mallory!]) {
      expect((await intruder.post(`/api/me/follow-requests/${fan!.id}/accept`)).status).toBe(404);
      expect((await intruder.del(`/api/me/follow-requests/${fan!.id}`)).status).toBe(404);
    }
    expect((await closed.get('/api/me/follow-requests')).body.items).toHaveLength(1);
  });

  it('cannot undo somebody else block', async () => {
    const [victim, blocked] = await actors(app, 2);
    await victim!.put(`/api/users/${blocked!.id}/block`);
    await blocked!.del(`/api/users/${victim!.id}/block`);
    expect((await blocked!.get(`/api/users/${victim!.username}`)).status).toBe(404);
  });
});
