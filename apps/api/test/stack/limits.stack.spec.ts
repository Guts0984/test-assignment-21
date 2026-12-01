import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newIdentity } from '../attacker/actors';
import { testEnvSource } from '../attacker/env';
import { client } from '../attacker/client';
import { burst } from '../attacker/race';
import { STACK, stack, type Stack } from './harness';

const env = testEnvSource();
let s: Stack;
beforeAll(async () => {
  s = stack();
  await s.healthy();
});
afterAll(() => s.close());

const anonymous = () => client({ port: STACK.port, ip: '127.0.0.1' });

/** Runs a script in its own container: a separate client machine with its own address. */
const fromAnotherMachine = async (ip: string, script: string) => {
  const { stdout } = await s.docker(
    'run',
    '--rm',
    '--network',
    STACK.edgeNetwork,
    // Chosen, because Docker hands a freed address straight to the next container.
    '--ip',
    ip,
    'node:24-bookworm-slim',
    'node',
    '-e',
    script,
  );
  return JSON.parse(stdout) as number[];
};

const loginScript = (email: string, password: string, attempts: number, spoof = '') => `
  (async () => {
    const statuses = [];
    for (let i = 0; i < ${attempts}; i += 1) {
      const response = await fetch('http://nginx:8080/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(${JSON.stringify(spoof)} && {
          'x-forwarded-for': ${JSON.stringify(spoof)}, 'x-real-ip': ${JSON.stringify(spoof)} }) },
        body: ${JSON.stringify(JSON.stringify({ email, password }))},
      });
      statuses.push(response.status);
    }
    process.stdout.write(JSON.stringify(statuses));
  })();`;

describe('limits behind nginx', () => {
  it('is one limit across three copies: a parallel burst cannot exceed it', async () => {
    const me = await s.person();
    const max = Number(env['RL_LIKES_MAX']);
    const post = (await me.post('/api/posts', { text: 'like me' })).body.id as string;
    const replies = await burst(max * 3, () => me.put(`/api/posts/${post}/like`));
    expect(replies.filter((r) => r.status === 200)).toHaveLength(max);
    expect(replies.filter((r) => r.status === 429)).toHaveLength(max * 2);
    const limited = replies.find((r) => r.status === 429)!;
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
    const other = await s.person();
    expect((await other.put(`/api/posts/${post}/like`)).status).toBe(200);
  });

  it('spoofed address headers neither get around a limit nor reach the victim', async () => {
    const email = newIdentity().email;
    const replies = await burst(40, (i) =>
      anonymous().send('POST', '/api/auth/login', {
        json: { email, password: 'wrong-password' },
        headers: { 'x-forwarded-for': `203.0.113.${i}`, 'x-real-ip': `198.51.100.${i}` },
      }),
    );
    expect(replies.filter((r) => r.status === 401)).toHaveLength(
      Number(env['RL_LOGIN_IP_EMAIL_MAX']),
    );
  });

  it('one machine flooding a login leaves the owner on another machine untouched', async () => {
    const victim = newIdentity();
    expect((await anonymous().post('/api/auth/register', victim)).status).toBe(202);
    const attacker = await fromAnotherMachine(
      '172.31.251.200',
      loginScript(victim.email, 'wrong-password', 30, '172.31.251.201'),
    );
    expect(attacker.filter((status) => status === 401).length).toBe(
      Number(env['RL_LOGIN_IP_EMAIL_MAX']),
    );
    expect(attacker.at(-1)).toBe(429);
    const owner = await fromAnotherMachine(
      '172.31.251.201',
      loginScript(victim.email, victim.password, 1),
    );
    expect(owner).toEqual([200]);
  });
});
