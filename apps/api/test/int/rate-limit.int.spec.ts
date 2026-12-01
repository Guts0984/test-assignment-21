import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actor, actors, newIdentity } from '../attacker/actors';
import { startApp, type TestApp } from '../attacker/app';
import { client, type Reply } from '../attacker/client';

const MAX = 3;
let app: TestApp;
beforeAll(async () => {
  app = await startApp({
    RL_LOGIN_IP_MAX: String(MAX + 2),
    RL_LOGIN_IP_EMAIL_MAX: String(MAX),
    RL_REGISTER_IP_MAX: String(MAX),
    RL_FOLLOWS_MAX: String(MAX),
  });
});
afterAll(() => app.close());

const expectLimited = (reply: Reply) => {
  expect(reply.status).toBe(429);
  expect(reply.body.error.code).toBe('RATE_LIMITED');
  expect(Number(reply.headers['retry-after'])).toBeGreaterThan(0);
  expect(Number(reply.headers['retry-after'])).toBeLessThanOrEqual(60);
};

const times = async (n: number, call: (i: number) => Promise<Reply>) => {
  const replies: Reply[] = [];
  for (let i = 0; i < n; i += 1) replies.push(await call(i));
  return replies;
};

type Case = {
  readonly limit: string;
  readonly allowed: number;
  /** Returns a call from one identity; a second call of this factory is somebody else. */
  readonly someone: () => Promise<(i: number) => Promise<Reply>>;
};

const cases: readonly Case[] = [
  {
    limit: 'login per IP and e-mail',
    allowed: MAX,
    someone: async () => {
      const http = client({ port: app.port });
      const email = newIdentity().email;
      return () => http.post('/api/auth/login', { email, password: 'wrong-password' });
    },
  },
  {
    limit: 'login per IP',
    allowed: MAX + 2,
    someone: async () => {
      const http = client({ port: app.port });
      return () =>
        http.post('/api/auth/login', { email: newIdentity().email, password: 'wrong-password' });
    },
  },
  {
    limit: 'registration per IP',
    allowed: MAX,
    someone: async () => {
      const http = client({ port: app.port });
      return () => http.post('/api/auth/register', newIdentity());
    },
  },
  {
    limit: 'follow actions per user',
    allowed: MAX,
    someone: async () => {
      const [me, other] = await actors(app, 2);
      return (i) =>
        i % 2
          ? me!.del(`/api/users/${other!.id}/follow`)
          : me!.put(`/api/users/${other!.id}/follow`);
    },
  },
];

describe('rate limits', () => {
  it.each(cases)('$limit', async ({ allowed, someone }) => {
    const call = await someone();
    const replies = await times(allowed + 2, call);
    expect(replies.slice(0, allowed).every((r) => r.status !== 429)).toBe(true);
    replies.slice(allowed).forEach(expectLimited);
    const bystander = await someone();
    expect((await bystander(0)).status).not.toBe(429);
  });

  it('counts a user across addresses, not an address across users', async () => {
    const me = await actor(app);
    const other = await actor(app);
    const elsewhere = client({ port: app.port });
    for (const [name, value] of me.cookies) elsewhere.cookies.set(name, value);
    await times(MAX, () => me.put(`/api/users/${other.id}/follow`));
    expectLimited(await elsewhere.put(`/api/users/${other.id}/follow`));
  });
});
