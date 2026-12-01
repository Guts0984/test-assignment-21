import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actor, newIdentity } from '../attacker/actors';
import { startApp, type TestApp } from '../attacker/app';
import { client } from '../attacker/client';
import { burst } from '../attacker/race';

let app: TestApp;
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());

describe('lockout by a known e-mail', () => {
  it('500 wrong passwords: the attacker is stopped, the victim logs in at the first try', async () => {
    const victim = await actor(app);
    const attacker = client({ port: app.port });
    const replies = await burst(500, () =>
      attacker.post('/api/auth/login', { email: victim.email, password: 'wrong-password' }),
    );
    expect(replies.filter((r) => r.status === 401).length).toBeLessThanOrEqual(
      app.env.RL_LOGIN_IP_EMAIL_MAX,
    );
    expect(replies.filter((r) => r.status === 429).length).toBeGreaterThanOrEqual(495);
    expect(replies.every((r) => r.status === 401 || r.status === 429)).toBe(true);

    const home = client({ port: app.port });
    const login = await home.post('/api/auth/login', {
      email: victim.email,
      password: victim.password,
    });
    expect(login.status).toBe(200);
  });

  it('registration spam about an existing e-mail does not affect its owner', async () => {
    const victim = await actor(app);
    const attacker = client({ port: app.port });
    await burst(100, () =>
      attacker.post('/api/auth/register', { ...newIdentity(), email: victim.email }),
    );
    const home = client({ port: app.port });
    const login = await home.post('/api/auth/login', {
      email: victim.email,
      password: victim.password,
    });
    expect(login.status).toBe(200);
  });

  it('ignores a spoofed X-Forwarded-For from outside the proxy network', async () => {
    const victim = await actor(app);
    const attacker = client({ port: app.port });
    const replies = await burst(60, (i) =>
      attacker.send('POST', '/api/auth/login', {
        json: { email: victim.email, password: 'wrong-password' },
        headers: { 'x-forwarded-for': `203.0.113.${i}`, 'x-real-ip': victim.ip },
      }),
    );
    expect(replies.filter((r) => r.status === 429).length).toBeGreaterThanOrEqual(55);
    const login = await victim.post('/api/auth/login', {
      email: victim.email,
      password: victim.password,
    });
    expect(login.status).toBe(200);
  });
});
