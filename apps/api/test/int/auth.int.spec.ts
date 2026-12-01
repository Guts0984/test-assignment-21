import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actor, newIdentity } from '../attacker/actors';
import { startApp, type TestApp } from '../attacker/app';
import { client } from '../attacker/client';

let app: TestApp;
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());

describe('auth', () => {
  it('registers, logs in, rotates refresh', async () => {
    const me = await actor(app);
    const first = me.cookies.get('rt');
    expect((await me.get('/api/auth/me')).body).toMatchObject({
      id: me.id,
      email: me.email,
      username: me.username,
      isPrivate: false,
    });
    expect((await me.post('/api/auth/refresh')).status).toBe(200);
    expect(me.cookies.get('rt')).not.toBe(first);
    expect((await me.get('/api/auth/me')).status).toBe(200);
  });

  it('sets session cookies that scripts cannot read and other sites cannot send', async () => {
    const identity = newIdentity();
    const http = client({ port: app.port });
    await http.post('/api/auth/register', identity);
    const reply = await http.post('/api/auth/login', {
      email: `  ${identity.email.toUpperCase()} `,
      password: identity.password,
    });
    expect(reply.status).toBe(200);
    const cookies = reply.headers['set-cookie'] ?? [];
    expect(cookies).toHaveLength(2);
    for (const cookie of cookies) {
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('SameSite=Lax');
    }
    expect(cookies.find((c) => c.startsWith('rt='))).toContain('Path=/api/auth');
  });

  it('stores only hashes', async () => {
    const me = await actor(app);
    const user = await app.db.prisma.users.findUnique({ where: { id: me.id } });
    expect(user?.password_hash).toMatch(/^\$argon2id\$/);
    const tokens = await app.db.prisma.refresh_tokens.findMany({ where: { user_id: me.id } });
    expect(Buffer.from(tokens[0]!.token_hash).toString('base64url')).not.toBe(me.cookies.get('rt'));
  });

  it('refuses a taken username, also one raced by parallel registrations', async () => {
    const wanted = newIdentity().username;
    const replies = await Promise.all(
      Array.from({ length: 6 }, () =>
        client({ port: app.port }).post('/api/auth/register', {
          ...newIdentity(),
          username: wanted,
        }),
      ),
    );
    expect(replies.map((r) => r.status).sort()).toEqual([202, 409, 409, 409, 409, 409]);
    expect(await app.db.prisma.users.count({ where: { username: wanted } })).toBe(1);
  });

  it('keeps the first owner of an e-mail when it is registered twice at once', async () => {
    const identity = newIdentity();
    const replies = await Promise.all(
      Array.from({ length: 5 }, () =>
        client({ port: app.port }).post('/api/auth/register', {
          ...identity,
          username: newIdentity().username,
        }),
      ),
    );
    expect(replies.map((r) => r.status)).toEqual([202, 202, 202, 202, 202]);
    expect(await app.db.prisma.users.count({ where: { email: identity.email } })).toBe(1);
  });

  it('ends the session on logout', async () => {
    const me = await actor(app);
    const stolen = me.cookies.get('rt')!;
    await me.post('/api/auth/logout');
    expect((await me.get('/api/auth/me')).status).toBe(401);
    me.cookies.set('rt', stolen);
    expect((await me.post('/api/auth/refresh')).status).toBe(401);
  });
});
