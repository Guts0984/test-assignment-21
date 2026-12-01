import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startApp, type TestApp } from '../attacker/app';
import { client } from '../attacker/client';
import { buildOpenApi } from '../../src/openapi';

let app: TestApp;
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());

/** Everything else must demand a session. Adding to this list is a security decision. */
const PUBLIC = new Set([
  'get /api/health',
  'post /api/auth/register',
  'post /api/auth/login',
  'post /api/auth/refresh',
  'post /api/auth/logout',
]);

type Layer = { route?: { path: string; methods: Record<string, boolean> } };

/** The router's own table, so a route cannot hide from the sweep. */
const routes = () => {
  const server = app.app.getHttpAdapter().getInstance() as { router: { stack: Layer[] } };
  return server.router.stack.flatMap(({ route }) =>
    route?.path.startsWith('/api/')
      ? Object.keys(route.methods).map((method) => `${method} ${route.path}`)
      : [],
  );
};

describe('route sweep', () => {
  it('sees the routes that OpenAPI documents', () => {
    const documented = Object.entries(buildOpenApi(app.app).paths).flatMap(([path, item]) =>
      Object.keys(item).map((method) => `${method} ${path.replace(/\{(\w+)\}/g, ':$1')}`),
    );
    expect(routes().sort()).toEqual(documented.sort());
    expect(routes().length).toBeGreaterThan(10);
  });

  it('answers 401 on every protected route without a session', async () => {
    const stranger = client({ port: app.port });
    const protectedRoutes = routes().filter((route) => !PUBLIC.has(route));
    for (const route of protectedRoutes) {
      const [method = '', path = ''] = route.split(' ');
      const reply = await stranger.send(method.toUpperCase(), path.replace(/:\w+/g, '1'));
      expect(reply.status, route).toBe(401);
      expect(reply.body.error.code, route).toBe('UNAUTHENTICATED');
    }
  });
});
