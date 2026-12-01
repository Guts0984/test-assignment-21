import { errorBodySchema } from '@app/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actor, newIdentity, type Actor } from '../attacker/actors';
import { startApp, type TestApp } from '../attacker/app';
import { client, type Reply, type RequestOptions } from '../attacker/client';

let app: TestApp;
let me: Actor;
beforeAll(async () => {
  app = await startApp({ RL_REGISTER_IP_MAX: '10000' });
  me = await actor(app);
});
afterAll(() => app.close());

/** A clean refusal: expected status, shared schema, nothing about the internals. */
const expectCoded = (reply: Reply, status: number, code: string) => {
  expect(reply.status).toBe(status);
  expect(errorBodySchema.parse(reply.body).error.code).toBe(code);
  expect(JSON.stringify(reply.body)).not.toMatch(
    /Internal server error|stack|SELECT |INSERT |node_modules|\.ts:/,
  );
};

const json = { 'content-type': 'application/json' };

const register: readonly (readonly [string, RequestOptions, number, string])[] = [
  ['empty body', {}, 400, 'VALIDATION_FAILED'],
  ['broken JSON', { raw: '{"email":', headers: json }, 400, 'MALFORMED_REQUEST'],
  ['JSON string', { raw: '"hi"', headers: json }, 400, 'MALFORMED_REQUEST'],
  ['JSON array', { raw: '[]', headers: json }, 400, 'VALIDATION_FAILED'],
  [
    '__proto__ key',
    { raw: '{"__proto__":{"admin":true}}', headers: json },
    400,
    'MALFORMED_REQUEST',
  ],
  [
    'nested constructor key',
    { raw: '{"name":{"constructor":{}}}', headers: json },
    400,
    'MALFORMED_REQUEST',
  ],
  [
    'oversized body',
    { raw: JSON.stringify({ name: 'x'.repeat(70_000) }), headers: json },
    413,
    'PAYLOAD_TOO_LARGE',
  ],
  [
    'form body',
    { raw: 'email=a@b.c', headers: { 'content-type': 'application/x-www-form-urlencoded' } },
    415,
    'UNSUPPORTED_MEDIA_TYPE',
  ],
  [
    'unknown charset',
    { raw: '{}', headers: { 'content-type': 'application/json; charset=klingon' } },
    415,
    'UNSUPPORTED_MEDIA_TYPE',
  ],
  ['extra field', { json: { ...newIdentity(), role: 'admin' } }, 400, 'VALIDATION_FAILED'],
  ['id in body', { json: { ...newIdentity(), id: 1 } }, 400, 'VALIDATION_FAILED'],
  [
    'wrong types',
    { json: { email: 1, password: [], username: {}, name: null } },
    400,
    'VALIDATION_FAILED',
  ],
  ['NUL byte', { json: { ...newIdentity(), name: 'a\u0000' } }, 400, 'VALIDATION_FAILED'],
  [
    'huge password',
    { json: { ...newIdentity(), password: 'x'.repeat(5000) } },
    400,
    'VALIDATION_FAILED',
  ],
  [
    'bad nick',
    { json: { ...newIdentity(), username: "a'; DROP TABLE users;--" } },
    400,
    'VALIDATION_FAILED',
  ],
];

describe('hostile input', () => {
  it.each(register)('registration: %s', async (_, init, status, code) => {
    const reply = await client({ port: app.port }).send('POST', '/api/auth/register', init);
    expectCoded(reply, status, code);
  });

  it('names the broken fields', async () => {
    const reply = await client({ port: app.port }).post('/api/auth/register', {
      ...newIdentity(),
      email: 'nope',
      password: 'short',
    });
    const fields = reply.body.error.fields.map((f: { path: string }) => f.path);
    expect(fields.sort()).toEqual(['email', 'password']);
  });

  it.each(['0', '-1', '1.5', '1e3', 'abc', '99999999999', '2147483648', '%20', '1%3BSELECT'])(
    'user id %s',
    async (id) => {
      expectCoded(await me.put(`/api/users/${id}/follow`), 400, 'VALIDATION_FAILED');
    },
  );

  it.each([
    'limit=0',
    'limit=51',
    'limit=-1',
    'limit=1e9',
    'limit=abc',
    'limit=1&limit=2',
    'cursor=abc',
    'cursor=-1',
    'cursor=99999999999999999999',
    'admin=true',
  ])('list query ?%s', async (query) => {
    expectCoded(await me.get(`/api/me/blocks?${query}`), 400, 'VALIDATION_FAILED');
  });

  it.each([
    ['unknown route', '/api/nope', 404, 'NOT_FOUND'],
    ['undecodable URL', '/api/users/%E0%A4%A', 400, 'MALFORMED_REQUEST'],
    ['traversal', '/api/users/..%2F..%2Fetc%2Fpasswd', 400, 'VALIDATION_FAILED'],
    ['encoded NUL', '/api/users/%00', 400, 'VALIDATION_FAILED'],
  ])('%s', async (_, path, status, code) => {
    expectCoded(await me.get(path), status, code);
  });

  it.each([
    'limit=500',
    'cursor=abc',
    'cursor=djE6MA',
    `cursor=${'a'.repeat(500)}`,
    `cursor=${encodeURIComponent("' OR 1=1")}`,
    'offset=10',
  ])('bad cursor or page: ?%s is a coded 400', async (query) => {
    expectCoded(await me.get(`/api/feed?${query}`), 400, 'VALIDATION_FAILED');
  });

  it.each(['0', '-1', 'abc', '9223372036854775808', '1.0', '0x10'])('post id %s', async (id) => {
    expectCoded(await me.get(`/api/posts/${id}`), 400, 'VALIDATION_FAILED');
    expectCoded(await me.put(`/api/posts/${id}/like`), 400, 'VALIDATION_FAILED');
  });

  it.each([
    [{ since: 'x' }, '/api/feed/new?since=x'],
    [{}, '/api/search/users'],
    [{}, '/api/search/users?q='],
    [{}, `/api/search/users?q=${'a'.repeat(51)}`],
    [{}, '/api/search/users?q=a&q=b'],
    [{}, '/api/search/users?q[a]=1'],
  ])('query %#: %s', async (_, path) => {
    expectCoded(await me.get(path), 400, 'VALIDATION_FAILED');
  });

  it('refuses oversized and wrong-typed id lists', async () => {
    for (const ids of [[], Array.from({ length: 101 }, () => '1'), [1], 'x', [null]]) {
      expectCoded(await me.post('/api/feed/visible', { ids }), 400, 'VALIDATION_FAILED');
    }
  });
});
