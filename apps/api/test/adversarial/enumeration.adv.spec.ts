import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actor, newIdentity } from '../attacker/actors';
import { startApp, type TestApp } from '../attacker/app';
import { client, type Reply } from '../attacker/client';

let app: TestApp;
beforeAll(async () => {
  app = await startApp({
    RL_LOGIN_IP_MAX: '10000',
    RL_LOGIN_IP_EMAIL_MAX: '10000',
    RL_REGISTER_IP_MAX: '10000',
    // Expensive enough for a skipped hash to stand out clearly.
    ARGON2_MEMORY_KIB: '19456',
  });
});
afterAll(() => app.close());

const median = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

/** Alternates the two cases, so drift in machine speed hits both alike. */
const compare = async (first: () => Promise<Reply>, second: () => Promise<Reply>) => {
  const timed = async (call: () => Promise<Reply>) => {
    const from = performance.now();
    const reply = await call();
    return { reply, ms: performance.now() - from };
  };
  const a = [];
  const b = [];
  for (let i = 0; i < 25; i += 1) {
    a.push(await timed(first));
    b.push(await timed(second));
  }
  return {
    replies: [a[0]!.reply, b[0]!.reply] as const,
    ratio: median(a.map((x) => x.ms)) / median(b.map((x) => x.ms)),
  };
};

describe('account enumeration', () => {
  it('login: wrong password and unknown e-mail look and cost the same', async () => {
    const victim = await actor(app);
    const http = client({ port: app.port });
    const attempt = (email: string) =>
      http.post('/api/auth/login', { email, password: 'wrong-password' });
    const { replies, ratio } = await compare(
      () => attempt(victim.email),
      () => attempt(newIdentity().email),
    );
    expect(replies[0].status).toBe(401);
    expect(replies[1].body).toEqual(replies[0].body);
    expect(ratio).toBeGreaterThan(0.6);
    expect(ratio).toBeLessThan(1.6);
  });

  it('registration: a taken e-mail looks and costs the same as a free one', async () => {
    const victim = await actor(app);
    const http = client({ port: app.port });
    const { replies, ratio } = await compare(
      () => http.post('/api/auth/register', { ...newIdentity(), email: victim.email }),
      () => http.post('/api/auth/register', newIdentity()),
    );
    expect(replies[0].status).toBe(202);
    expect(replies[1].status).toBe(202);
    expect(replies[1].body).toEqual(replies[0].body);
    expect(ratio).toBeGreaterThan(0.6);
    expect(ratio).toBeLessThan(1.6);
  });
});
