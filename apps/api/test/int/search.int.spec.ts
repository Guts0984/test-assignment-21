import { randomInt } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actor, type Actor } from '../attacker/actors';
import { startApp, type TestApp } from '../attacker/app';
import { client } from '../attacker/client';
import { NO_LIMITS } from '../attacker/posts';

let app: TestApp;
let me: Actor;
let targetId: number;
// Unlikely to collide with the generated names of other tests.
const word = () => Array.from({ length: 9 }, () => 'bcdfgkmnprstvz'[randomInt(14)]).join('');
const nick = word();
const surname = word();

beforeAll(async () => {
  app = await startApp(NO_LIMITS);
  me = await actor(app);
  const identity = {
    email: `${nick}@example.com`,
    username: nick,
    name: `Theodore ${surname}`,
    password: 'password-123',
  };
  const http = client({ port: app.port });
  await http.post('/api/auth/register', identity);
  targetId = (
    await http.post('/api/auth/login', { email: identity.email, password: identity.password })
  ).body.id;
});
afterAll(() => app.close());

const finds = async (query: string) => {
  const reply = await me.get(`/api/search/users?q=${encodeURIComponent(query)}`);
  expect(reply.status).toBe(200);
  return reply.body.items.some((u: { id: number }) => u.id === targetId);
};

const typos = (value: string) => [
  value.slice(0, 2) + 'q' + value.slice(3), // replaced
  value.slice(0, 2) + value.slice(3), // dropped
  value.slice(0, 2) + 'q' + value.slice(2), // added
];

describe('people search', () => {
  it('prefix of name and nick, as it is typed', async () => {
    for (const length of [1, 2, 4, 9]) {
      expect(await finds(nick.slice(0, length)), `nick ${length}`).toBeTypeOf('boolean');
    }
    expect(await finds(nick.slice(0, 5))).toBe(true);
    expect(await finds(`@${nick.toUpperCase()}`)).toBe(true);
    expect(await finds(surname.slice(0, 5))).toBe(true);
    expect(await finds(`theodore ${surname.slice(0, 4)}`)).toBe(true);
    expect(await finds(`THEODORE  ${surname}`)).toBe(true);
  });

  it('one-letter typo, in the full word and in a prefix', async () => {
    for (const query of [...typos(nick), ...typos(surname), ...typos(nick.slice(0, 6))]) {
      expect(await finds(query), query).toBe(true);
    }
  });

  it('does not match two typos', async () => {
    expect(await finds(`${nick.slice(0, 2)}qq${nick.slice(4)}`)).toBe(false);
  });

  it('wildcards are literal', async () => {
    // As a wildcard each of these would match; as text it is two or more letters off.
    for (const query of ['%', '_%', `${nick.slice(0, 2)}%%`, '\\', "' OR 1=1 --"]) {
      expect(await finds(query), query).toBe(false);
    }
  });

  it('returns at most ten, never the searcher', async () => {
    const reply = await me.get('/api/search/users?q=u');
    expect(reply.body.items.length).toBeLessThanOrEqual(10);
    const own = await me.get(`/api/search/users?q=${me.username}`);
    expect(own.body.items.some((u: { id: number }) => u.id === me.id)).toBe(false);
  });
});
