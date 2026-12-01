import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actors } from '../attacker/actors';
import { startApp, type TestApp } from '../attacker/app';

let app: TestApp;
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());

describe('cross-site requests', () => {
  it.each([
    [{ origin: 'https://evil.example' }],
    [{ origin: 'null' }],
    [{ origin: 'http://localhost:8080.evil.example' }],
    [{ 'sec-fetch-site': 'cross-site' }],
  ])('refuses a write with %o even with valid cookies', async (headers) => {
    const [victim, other] = await actors(app, 2);
    const reply = await victim!.send('PUT', `/api/users/${other!.id}/block`, { headers });
    expect(reply.status).toBe(403);
    expect(reply.body.error.code).toBe('FORBIDDEN');
    expect((await victim!.get('/api/me/blocks')).body.items).toEqual([]);
  });

  it('accepts the app own origin and grants CORS to nobody else', async () => {
    const [me, other] = await actors(app, 2);
    const own = await me!.send('PUT', `/api/users/${other!.id}/follow`, {
      headers: { origin: app.env.PUBLIC_ORIGIN },
    });
    expect(own.status).toBe(200);
    const foreign = await me!.send('OPTIONS', '/api/auth/me', {
      headers: { origin: 'https://evil.example', 'access-control-request-method': 'GET' },
    });
    expect(foreign.headers['access-control-allow-origin']).toBeUndefined();
  });
});
