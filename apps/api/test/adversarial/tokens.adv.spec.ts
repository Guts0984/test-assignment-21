import { SignJWT, UnsecuredJWT } from 'jose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actor } from '../attacker/actors';
import { startApp, type TestApp } from '../attacker/app';
import { client } from '../attacker/client';
import { burst } from '../attacker/race';

let app: TestApp;
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());

const withAccess = async (token: string) => {
  const http = client({ port: app.port });
  http.cookies.set('at', token);
  return (await http.get('/api/auth/me')).status;
};

describe('tokens', () => {
  it('refuses forged, unsigned and expired access tokens', async () => {
    const victim = await actor(app);
    const claims = new SignJWT({ sid: 'x' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(String(victim.id));
    const wrongKey = await claims
      .setExpirationTime('5m')
      .sign(new TextEncoder().encode('guess'.repeat(8)));
    const expired = await new SignJWT({ sid: 'x' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(String(victim.id))
      .setExpirationTime(Math.floor(Date.now() / 1000) - 5)
      .sign(new TextEncoder().encode(app.env.JWT_ACCESS_SECRET));
    const unsigned = new UnsecuredJWT({ sid: 'x' }).setSubject(String(victim.id)).encode();
    const real = victim.cookies.get('at')!;
    const [head, payload, signature] = real.split('.');
    const swapped = Buffer.from(
      JSON.stringify({
        ...(JSON.parse(Buffer.from(payload!, 'base64url').toString()) as object),
        sub: String(victim.id + 1),
      }),
    ).toString('base64url');
    for (const token of [wrongKey, expired, unsigned, `${head}.${swapped}.${signature}`, '']) {
      expect(await withAccess(token)).toBe(401);
    }
    expect(await withAccess(real)).toBe(200);
  });

  it('reuse revokes the family', async () => {
    const victim = await actor(app);
    const stolen = victim.cookies.get('rt')!;
    expect((await victim.post('/api/auth/refresh')).status).toBe(200);
    const fresh = victim.cookies.get('rt')!;

    const thief = client({ port: app.port });
    thief.cookies.set('rt', stolen);
    expect((await thief.post('/api/auth/refresh')).status).toBe(401);

    victim.cookies.set('rt', fresh);
    expect((await victim.post('/api/auth/refresh')).status).toBe(401);
  });

  it('lets a token be swapped once even under a parallel race', async () => {
    for (let round = 0; round < 10; round += 1) {
      const victim = await actor(app);
      const token = victim.cookies.get('rt')!;
      const replies = await burst(6, () => {
        const http = client({ port: app.port });
        http.cookies.set('rt', token);
        return http.post('/api/auth/refresh');
      });
      expect(replies.filter((r) => r.status === 200)).toHaveLength(1);
      expect(replies.filter((r) => r.status === 401)).toHaveLength(5);
    }
  });

  it('treats a refresh token as no access token', async () => {
    const victim = await actor(app);
    expect(await withAccess(victim.cookies.get('rt')!)).toBe(401);
  });
});
