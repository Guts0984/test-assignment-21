import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actor } from '../attacker/actors';
import { startApp, type TestApp } from '../attacker/app';
import { client } from '../attacker/client';

let app: TestApp;
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());

describe('security headers', () => {
  it('API answers, errors included, cannot be sniffed, framed or embedded', async () => {
    const me = await actor(app);
    for (const reply of [
      await me.get('/api/auth/me'),
      await client({ port: app.port }).get('/api/feed'),
      await me.get('/api/nope'),
    ]) {
      expect(reply.headers['x-content-type-options']).toBe('nosniff');
      expect(reply.headers['content-security-policy']).toContain("default-src 'none'");
      expect(reply.headers['content-security-policy']).toContain("frame-ancestors 'none'");
      expect(reply.headers['cross-origin-resource-policy']).toBe('same-origin');
      expect(reply.headers['cache-control']).toBe('no-store');
      expect(reply.headers['x-powered-by']).toBeUndefined();
    }
  });

  it('the documentation page keeps a script policy', async () => {
    const reply = await client({ port: app.port }).get('/docs');
    expect(reply.headers['content-security-policy']).toContain("script-src 'self'");
  });
});
