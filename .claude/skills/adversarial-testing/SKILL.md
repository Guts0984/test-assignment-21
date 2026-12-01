# Adversarial testing

Find bugs, don't confirm happy paths. Every test must be able to fail. Few sharp tests over many shallow ones.

## Setup

- Real Postgres, Redis, BullMQ, MinIO. Never mock them.
- Most tests: real Nest app on an ephemeral port + real worker process. Cross-stack suite only for multi-copy, client-IP and socket cases: nginx + `api` ×3 + 2 workers.
- Helpers in `apps/api/test/attacker/` (functional): `client({ ip, auth })` (distinct IP via `localAddress: 127.0.0.N`), `burst({ n, fn })` (start barrier), `socket({ auth, copy })` (records events), `worker.kill9(i)/restart(i)`, `redis.flushAll()/stop()/start()`, `pollUntil(fn, timeoutMs)`, `recount()` (counters recomputed from tables).
- Assert status, body and db side effects; check unrelated users are unaffected. Race tests loop ~10×.

## Invariants (one test each, end with `recount()` where counters are involved)

1. **No leaks:** while the reader polls feed, profile, search, notifications and socket, the author is unfollowed / blocks / goes private / deletes the post → gone everywhere within 2 s; also with a warm cache.
2. **Feed:** 200 readers page with cursors while followees publish → no duplicate, no gap (compare against a db snapshot).
3. **Fan-out once:** `kill -9` worker mid-fan-out of the 50k author, restart → each follower has the post exactly once; users who unfollowed mid-fan-out don't see it.
4. **Counters:** like/unlike bursts across 3 copies + `kill -9` of an api copy and the worker → counts equal recount, never negative; repeat like is a no-op.
5. **Notifications:** duplicate jobs on 2 workers → event counted once; unlike removes the actor; blocked user never joins a group; socket ≤ 1 emit/s.
6. **No Redis:** `FLUSHALL` and stopped Redis during feed reads and likes → zero errors, zero wrong answers; recovery after restart; outbox reconciler delivers pending jobs exactly once.

## Security

- **Route sweep:** iterate the Nest route table; protected routes → 401 without auth.
- **Private content:** a private post is refused by id, comments, likes, search, direct photo URL and someone else's export link; blocked pairs see nothing of each other.
- **Tokens:** tampered, `alg: none`, expired, reused rotated refresh → rejected; reuse revokes the family.
- **Mass assignment:** `userId`, `authorId`, `likeCount`, `role` in bodies → rejected.
- **Email lockout:** attacker on IP X sends 500 wrong passwords for the victim's email → attacker gets 429; victim on IP Y logs in on the first try. Same for registration with an existing email (no enumeration: identical response shape and similar timing).
- **Limiter:** flood from IP X → 429 + `Retry-After` while IPs Y/Z get 2xx; spoofed `X-Forwarded-For` neither bypasses nor blocks a victim; limit is shared across 3 copies (parallel burst can't exceed it); Redis down → limiter falls back, no 500.
- **Uploads:** PHP/HTML/SVG renamed to `.jpg`, wrong `Content-Type`, polyglot, truncated image, 10 MB + 1 byte (→ 413), pixel bomb, filename with `../` → rejected with a coded error; EXIF GPS stripped from output; served with `nosniff`.

## Input

- One table-driven test per endpoint group: empty, oversized, wrong types, negative/huge page sizes, bad cursor, malformed JSON, oversized body, `__proto__`, SQL-injection string in search.
- Every error matches the shared error schema with a stable code; never 500, stack or SQL.

## E2E (Playwright) — few, never flaky

- Only the 5 assignment journeys (+ optional smoke): new-posts banner, block removes posts live, like in two tabs, photo preview size, scroll → post → Back restores position.
- Set up data through the API with fresh unique users per test; trigger "other user" actions through the API, not a second UI.
- `data-testid` selectors and web-first assertions (`expect(locator).toBeVisible()`, `toHaveText`), never `waitForTimeout`. Wait for an explicit app signal (e.g. `data-socket="connected"`) before triggering realtime events.
- Fixed viewport (375 px), fixtures committed, no external network.
- `retries: 0`; trace/screenshot on failure. Before commit run `--repeat-each=3`; any intermittent failure is a bug to fix, never a retry.

## Mutation check and report

Once green, temporarily disable: the auth guard, the visibility predicate, one zod validator, the like unique constraint, the rate limiter, the upload magic-byte check. The matching tests must fail. Restore. Record in `docs/SECURITY-TESTS.md` (attack | expected | result | test file, then mutation results). Bugs found → `docs/BUGS_FOUND.md`, test kept.
