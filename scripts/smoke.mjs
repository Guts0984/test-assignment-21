// Checks a running stack through nginx, as a person would use it.
// usage: node --env-file=.env scripts/smoke.mjs [base-url]
import assert from 'node:assert/strict';

const base = process.argv[2] ?? `http://127.0.0.1:${process.env.NGINX_PORT}`;
const password = process.env.SEED_PASSWORD;
let cookie = '';

const call = async (path, init = {}) => {
  const response = await fetch(`${base}${path}`, {
    ...init,
    headers: { cookie, origin: new URL(base).origin, ...init.headers },
  });
  const received = response.headers.getSetCookie().map((line) => line.split(';')[0]);
  if (received.length > 0) cookie = received.join('; ');
  return response;
};
const json = (body) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});
const until = async (what, probe) => {
  for (const deadline = Date.now() + 60_000; Date.now() < deadline;) {
    const found = await probe();
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`timed out: ${what}`);
};
const step = (name) => console.log(`ok  ${name}`);

assert.equal((await call('/api/health')).status, 200);
step('API health');
assert.equal((await call('/docs')).status, 200);
step('Swagger at /docs');
assert.equal((await call('/login')).status, 200);
step('web');
assert.equal((await call('/api/feed')).status, 401);
const login = await call('/api/auth/login', json({ email: 'user01@example.com', password }));
assert.equal(login.status, 200, await login.text());
step('demo login');
const feed = await (await call('/api/feed?limit=50')).json();
assert.ok(feed.items.length >= 20, 'the seed feed has posts');
step(`feed with ${feed.items.length} posts`);
const photo = await until('a processed demo photo', async () => {
  const page = await (await call('/api/feed?limit=50')).json();
  return page.items.flatMap((post) => post.photos)[0];
});
const image = await call(`/api/media/photos/${photo.id}/360`);
assert.equal(image.status, 200);
assert.equal(image.headers.get('content-type'), 'image/webp');
assert.equal(image.headers.get('x-content-type-options'), 'nosniff');
assert.match(image.headers.get('cache-control'), /private/);
const etag = image.headers.get('etag');
assert.ok(etag && (await image.arrayBuffer()).byteLength > 100);
assert.equal(
  (await call(`/api/media/photos/${photo.id}/360`, { headers: { 'if-none-match': etag } })).status,
  304,
);
assert.equal((await fetch(`${base}/_storage/feed/originals/${photo.id}`)).status, 404);
step('photo through nginx: headers, revalidation, storage not reachable');
const html = await (await call('/')).text();
assert.ok(html.includes('data-testid="post-card"'), 'the first posts are server-rendered');
step('server-rendered feed');
const big = await call('/api/photos?purpose=post', {
  method: 'POST',
  headers: { 'content-type': 'image/jpeg' },
  body: new Uint8Array(10 * 1024 * 1024 + 1),
});
assert.equal(big.status, 413);
assert.equal((await big.json()).error.code, 'PAYLOAD_TOO_LARGE');
step('oversized upload refused with the shared error format');
console.log('smoke: passed');
