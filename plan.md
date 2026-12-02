# plan.md

Status: **Phase 1, building** (plan approved; G1, G2, G3, G12 accepted as written). This file is the memory of the job.
Blocks: `B1…B10` build (B10 = bench + baseline), `O1…O10` one optimization each, `Z` final.
Test roots: `U` = colocated `*.spec.ts`; `int/` = `apps/api/test/int/`; `wint/` = `apps/worker/test/int/`; `adv/` = `apps/api/test/adversarial/` (real Nest app + real worker); `stack/` = `apps/api/test/stack/` (nginx + api ×3 + worker ×2); `qc/` = `apps/api/test/query-count/`; `e2e/` = `apps/web/e2e/`; `bench/` = `bench/src/processes/`.

## 0. Needed at approval

| # | Need | Why |
| --- | --- | --- |
| 1 | Nothing: `origin` = `Guts0984/test-assignment-21` (public, empty, admin rights) | Resolved. First push goes directly to `main`, since an empty remote has no branch to fast-forward; from B2 on `devN` → `main` |
| 2 | Confirm: the Linux-only sentence **goes into** the README | The last line of the prompt ("not that in readme") is read as "note that in readme" |
| 3 | Objections to assumptions G1, G2, G3, G12 | They define how the bench load is read, so they decide what "in budget" means |

## 1. Requirements matrix

### Scenarios

| ID | Requirement | Block | Proving test |
| --- | --- | --- | --- |
| S1 | Register by email, log in; profile: name, avatar, bio | B3, B6 (avatar), B8 | `int/auth.int.spec.ts` "registers, logs in, rotates refresh"; `int/profile.int.spec.ts` "updates name, bio, avatar" |
| S2 | Private account: only approved followers see posts | B3, B4 | `int/visibility.int.spec.ts` "private post: follower yes, stranger no" (matrix over every read path) |
| S3 | Follow, unfollow, accept requests, block | B3 | `int/graph.int.spec.ts` "follow state machine", "block removes both edges", "concurrent follow+block never leaves an edge" |
| S4 | Post: text + up to 4 photos; delete own post | B4, B6 | `int/posts.int.spec.ts` "5th photo rejected", "only the author deletes", "foreign photo id rejected" |
| S5 | Feed of followees, newest first, infinite scroll; pill "N new posts", feed does not jump | B4, B7 | `int/feed.int.spec.ts` "keyset order"; `e2e/new-posts.spec.ts` |
| S6 | Like, unlike, flat comments | B4, B8 | `int/likes.int.spec.ts` "repeat like is a no-op"; `int/comments.int.spec.ts` "create + keyset list, no nesting field accepted" |
| S7 | Notifications for likes, comments, follows; grouped "Anna and 1,240 other people liked your post" | B5, B8 | `wint/notifications.int.spec.ts` "groups same-type events"; U `apps/web/src/entities/notification/lib/format.spec.ts` "plural forms and number grouping" |
| S8 | People search by name and nick, suggestions while typing | B4, B8 | `int/search.int.spec.ts` "prefix of name and nick", "one-letter typo"; U `features/search-people/model/suggest.spec.ts` "debounces and drops stale answers" |
| S9 | Download an archive of all own data: posts, photos, comments, likes | B6, B8 | `wint/export.int.spec.ts` "zip holds every own row and photo, nothing foreign" |

### Rules

| ID | Requirement | Block | Proving test |
| --- | --- | --- | --- |
| R1 | Visibility: private → approved followers only; blocks hide both ways; one rule for feed, profile, search, comments, notifications, sockets; same with and without cache | B2–B6 | U `packages/shared/src/visibility/visibility.spec.ts` (truth table); `int/visibility.int.spec.ts` "SQL predicate equals shared function", "cold = warm = Redis down" |
| R2 | Freshness: own post immediately in own feed and profile; delete, unfollow, block, go-private clear all feeds and caches ≤ 2 s | B4, B5 | `int/freshness.int.spec.ts` "own post in feed and profile on next read, worker stopped"; `adv/no-leak.adv.spec.ts` |
| R3 | Feed by publication time, cursor paging, concurrent posts give no duplicate and no shift | B4 | `int/feed.int.spec.ts` "loaded pages do not shift"; `stack/feed-paging.stack.spec.ts` |
| R4 | Fan-out: 50k author does not delay others; job repeat creates no duplicates | B5, O2 | `wint/fanout.int.spec.ts` "job run twice → one row", "large author's job does not delay a normal one" |
| R5 | Counters (likes, comments, followers, following): lag ≤ 2 s, equal recount when quiet, never negative, repeat like no-op | B2, B4, O3 | `int/counters.int.spec.ts` "equal recount()", "CHECK rejects negative", "lag ≤ 2 s", "follow counters under follow/unfollow/block races" |
| R6 | Notifications: same-type events on a post → one; socket ≤ 1/s; unread exact | B5, B6 | `wint/notifications.int.spec.ts` "unread equals recount"; `stack/notifications.stack.spec.ts` "emit gaps ≥ 1 s, final state delivered" |
| R7 | Photos ≤ 10 MB JPEG/PNG/HEIC; worker makes 3 WebP sizes; feed and profile load by screen width; cache headers | B6, B7 | `wint/photos.int.spec.ts` "JPEG, PNG and real HEIC → 3 WebP"; `int/media.int.spec.ts` "ETag, Cache-Control, 304"; `e2e/photo-preview.spec.ts` |
| R8 | Export streamed, short-lived link | B6 | `wint/export.int.spec.ts` "RSS bounded on 20k posts"; `int/exports.int.spec.ts` "expired link refused" |
| R9 | Limits: login, registration, posts, likes, comments per minute, search; all values in `.env` | B3, B4 | `int/rate-limit.int.spec.ts` table test per limit; U `apps/api/src/config/env.spec.ts` "every limit comes from env" |
| R10 | Seed: 50 users, 500 posts, some photos, private accounts, blocks; logins in README | B2, B6 (photos) | `int/seed.int.spec.ts` "counts, private, blocks, photos, second run is a no-op, README logins work" |

### Processes (budgets are p95 after warm-up, api ×3 behind nginx, 4 CPU / 8 GB)

| ID | Load | Budget | Block | Proving test |
| --- | --- | --- | --- | --- |
| P1 | First feed page, 20 posts with counters, liked-by-me, previews; 200 readers, 2 000 followees each | < 50 ms; ≤ 3 SQL | B10, O1 | `bench/p01-feed-first.ts`; `qc/feed.qc.spec.ts` |
| P2 | Same readers, 50 pages deep | < 50 ms at any depth | B10, O1 | `bench/p02-feed-deep.ts` (p95 per depth decile, worst reported) |
| P3 | 50k author publishes while 50 normal authors publish | normal < 1 s; 50k < 5 s to the last follower | B10, O2 | `bench/p03-fanout.ts` |
| P4 | 3 000 likes+unlikes/s on one post through 3 copies | < 30 ms; exact after quiet; 0 timeouts | B10, O3 | `bench/p04-hot-like.ts` |
| P5 | 10 000 likes of one post in a minute | 1 grouped notification; not 10 000 rows; socket ≤ 1/s | B10, O4 | `bench/p05-like-notifications.ts` |
| P6 | Search 50 rps, prefixes + one-letter typos | < 30 ms | B10, O5 | `bench/p06-search.ts` (also asserts expected user is found) |
| P7 | 20 concurrent 10 MB uploads | ready < 3 s; worker peak < 300 MB | B10, O6 | `bench/p07-photos.ts` |
| P8 | Export: 20 000 posts, 50 000 likes | worker < 200 MB; feed p95 growth ≤ 20 % | B10, O7 | `bench/p08-export.ts` |
| P9 | `FLUSHALL` and Redis stop under P1 and P4 load | 0 errors, 0 wrong answers; feed < 200 ms; budgets back ≤ 60 s | B10, O8 | `bench/p09-no-redis.ts` |
| P10 | Feed on phone (Lighthouse mobile) | ≥ 90; JS ≤ 170 KB gzip; 1 000 posts ≤ 1 500 DOM nodes; Back restores place with 0 requests | B7, B10, O9 | `bench/p10-web.ts`; `e2e/back-position.spec.ts` |
| PB1 | Data: 50 000 users; author with all 50 000 followers; users with 200–2 000 followees; 100 000 posts | ≤ 60 s, ≤ 1 GB on disk | B10 | `bench/src/data/assert-data.ts` (counts, seconds, volume bytes; a miss fails the run) |
| PB2 | Runs all 10, prints process, p50, p95, budget, result; non-zero exit on a miss; separate stack, demo db untouched | — | B10 | U `bench/src/report/report.spec.ts` "one miss → exit 1"; `bench/src/guard.spec.ts` "refuses a non-bench project" |
| PJ1 | Straightforward version committed with its numbers | — | B10 | `bench/results/baseline.json` + `scripts/check-journal.mjs` |
| PJ2 | One commit per optimization; README per process: before/after, bottleneck and how found, change, cost; no-gain ones logged as reverted | — | O1–O10, Z | `scripts/check-journal.mjs` "each O commit has before/after JSON and a README row equal to it" |

### Invariants (hold across api copies, job repeats, worker `kill -9`, Redis loss)

| ID | Requirement | Block | Proving test |
| --- | --- | --- | --- |
| I1 | Cache never shows too much: 2 s after unfollow, block, go-private, delete the post is nowhere (feed, profile, search, notifications, socket), under concurrent reads | B5, B9 | `adv/no-leak.adv.spec.ts` (4 triggers × 5 surfaces, warm cache, ×10); `stack/no-leak.stack.spec.ts` (multi-copy + sockets) |
| I2 | Feed without duplicates or holes: 200 readers while followees publish | B9 | `stack/feed-paging.stack.spec.ts` "compared with a db snapshot" |
| I3 | Fan-out exactly once: worker `kill -9` mid fan-out of 50k; unfollowed do not get it | B5, B9, O2 | `stack/fanout-kill.stack.spec.ts` in forced-push and hybrid mode; `adv/fanout-kill.adv.spec.ts` (5k, in CI) |
| I4 | Counters exact after P4 load + `kill -9` of api copy and worker (likes, comments, follows) | B9, O3 | `stack/counters-kill.stack.spec.ts` |
| I5 | Event counted once with repeats and several workers; unliked leaves the group; blocked never joins | B5, B9 | `wint/notifications.int.spec.ts`; `stack/notifications.stack.spec.ts` "duplicate jobs, 2 workers" |
| I6 | Correct without Redis: `FLUSHALL` / stop at any moment | B5, B9, O8 | `adv/no-redis.adv.spec.ts` "leak, counter, paging suites rerun with Redis stopped"; `stack/no-redis.stack.spec.ts` |
| I7 | Permissions on the server: private post not readable by id, comments, likes, search, direct photo, export; bad input → one coded error format in OpenAPI; never "Internal server error" | B3–B6, B9 | `adv/private-content.adv.spec.ts`; `adv/input.adv.spec.ts`; `adv/openapi-errors.adv.spec.ts` "every operation declares the error schema" |

### Deliverables

| ID | Requirement | Block | Proving test |
| --- | --- | --- | --- |
| D1 | `apps/api`, `apps/worker`, `apps/web`, `packages/shared` | B1 | `scripts/check-layout.mjs` |
| D2 | `cp .env.example .env && docker compose up --build`; services postgres, redis, api ×3, nginx, worker, web, minio; migrations + seed automatic | B1, B9 | `scripts/smoke.mjs` "through nginx" (CI job `compose`) |
| D3 | Linux (macOS excluded, see V1); first run on an empty machine | B9 | CI job `compose` runs on a clean runner, no cache, no volumes |
| D4 | Swagger at `/docs`; generated client equals schema, checked in CI | B3, B7 | `scripts/smoke.mjs` "GET /docs 200"; CI step `client-diff` |
| D5 | `pnpm bench`: all 10 in budget | O1–O10, Z | final `bench/results/final.json`, exit 0 |
| D6 | CI query-count tests: feed, profile, comments, notifications constant with page size | B4, B5 | `qc/{feed,profile,comments,notifications}.qc.spec.ts` at 5/20/50 |
| D7 | Web works at 375 px | B7, B8 | all `e2e/*` run at 375 px; `e2e/support/layout.ts` asserts `scrollWidth ≤ 375` at the end of each journey |
| D8 | Forms show errors at fields | B8 | U `apps/web/src/shared/lib/form-errors.spec.ts` "server field errors map to fields"; component tests for login, register, profile, composer |
| D9 | e2e: follow → post shows as pill → tap puts it on top, no jump | B9 | `e2e/new-posts.spec.ts` |
| D10 | e2e: block → posts vanish from the open feed without reload | B9 | `e2e/block-live.spec.ts` |
| D11 | e2e: like/unlike in two tabs → counter and heart agree | B9 | `e2e/like-two-tabs.spec.ts` |
| D12 | e2e: photo upload → preview of the right size | B9 | `e2e/photo-preview.spec.ts` |
| D13 | e2e: deep scroll → post → Back → same position | B9 | `e2e/back-position.spec.ts` |
| D14 | README: run, tests, bench | B1→Z | `scripts/check-readme.mjs` (heading list + commands exist in package.json) |
| D15 | README: optimization journal | B10→Z | `scripts/check-journal.mjs` |
| D16 | README: fan-out and why the 50k author delays nobody | Z | `scripts/check-readme.mjs` |
| D17 | README: caches, contents, reset, why safe | Z | `scripts/check-readme.mjs` |
| D18 | README: counters and why exact | Z | `scripts/check-readme.mjs` |
| D19 | README: background jobs: when, retries, dedupe, recovery after Redis loss | Z | `scripts/check-readme.mjs` "each queue in code is in README" |
| D20 | README: indexes and constraints, which query uses which | Z | `scripts/check-readme.mjs` "each index in pg_indexes is in README"; `int/explain.int.spec.ts` "named queries use the named index" |
| D21 | README: decisions (all of sections 2–3 here) | Z | `scripts/check-readme.mjs` "every V/G id present" |

### Acceptance and non-functional

| ID | Check | Block | Proving test / script |
| --- | --- | --- | --- |
| A1 | Compose up on an empty machine | B9, Z | CI `compose`; final run from a clean clone with images, volumes and build cache of this project removed |
| A2 | Typecheck, lint, client unchanged, tests, CI on every commit | B1→Z | `scripts/check-ci-history.mjs` (every `main` sha has a green run) |
| A3 | `pnpm bench` all green | Z | `pnpm bench` exit 0 |
| A4 | Journal vs history | Z | `scripts/check-journal.mjs` |
| A5 | Unfollow, block, go-private, delete during reads → gone in 2 s | B9 | `stack/no-leak.stack.spec.ts` |
| A6 | 200 readers during publishing | B9 | `stack/feed-paging.stack.spec.ts` |
| A7 | Worker `kill -9` mid 50k fan-out | B9 | `stack/fanout-kill.stack.spec.ts` |
| A8 | 3 000 likes/s + api `kill -9`: < 30 ms, equals recount | O3, Z | `bench/p04-hot-like.ts` phase "kill" |
| A9 | 10 000 likes → one notification | O4 | `bench/p05-like-notifications.ts` |
| A10 | `FLUSHALL` + stop under load | O8 | `bench/p09-no-redis.ts` |
| A11 | SQL per feed page at 5/20/50: same, ≤ 3 | B4 | `qc/feed.qc.spec.ts` |
| A12 | Worker memory photos 300 MB / export 200 MB | O6, O7 | `bench/p07`, `bench/p08` |
| A13 | Lighthouse ≥ 90, JS ≤ 170 KB, DOM ≤ 1 500 | O9 | `bench/p10-web.ts` |
| A14 | Private post by id, comments, search, photo link, export → refused | B9 | `adv/private-content.adv.spec.ts` |
| A15 | README matches behavior and bench numbers | Z | `scripts/check-readme.mjs`, `scripts/check-journal.mjs` |
| N1 | What was and was not run on macOS is in the README | B1, dev20 | README "Platforms"; `scripts/check-readme.mjs` |
| N2 | No 500 / stack / SQL ever returned | B3 | `adv/input.adv.spec.ts` |
| N3 | Mutation check | Z | `docs/SECURITY-TESTS.md` |

## 2. Deviations

| ID | Conflict | Resolution |
| --- | --- | --- |
| V1 | Assignment: Linux **and** macOS for launch, tests, acceptance 1–2. The first version was Linux only | Withdrawn on 2026-12-02: the reviewer runs macOS. Measured on Docker Desktop for Linux; macOS itself is unverified and the README says so |
| V2 | Prompt commit plan says "CI-green on both OSes" | Contradicts V1 in the same prompt; Linux only |
| V3 | Assignment budgets refer to Docker Desktop 4 CPU / 8 GB; this host is native Linux with 8 threads, 19 GB | Here "CPU" = logical CPU. The host (i5-1155G7) has 1 chip, 4 cores, 8 threads; threads 4–7 are siblings of 0–3. Bench stack pinned to threads 0–3 (`cpuset`, one per core), memory limits sum to ≤ 8 GB. Load generator on 4–7: separate logical CPUs but the **same physical cores**, so it takes some speed from the stack. The bench prints the CPU layout; CPU ids come from the detected topology, not hard-coded |
| V4 | CLAUDE.md: jobs are re-enqueued **after** Redis returns. Assignment: without Redis everything works, only slower | Assignment wins: with Redis down the worker runs outbox rows directly from Postgres (`SKIP LOCKED`); BullMQ is only the fast path |
| V5 | CLAUDE.md: order by `(published_at, id)` | Post id is time-ordered and `published_at` is computed from it, so `ORDER BY id` is the same order with one index |
| V6 | CLAUDE.md: secrets required, no defaults. Assignment: `cp .env.example .env` must run with no manual steps | Code has no secret defaults; `.env.example` holds working, clearly marked dev-only values |
| V7 | CLAUDE.md allows one extra e2e smoke; prompt says exactly 5 | Exactly 5; smoke is `scripts/smoke.mjs` (HTTP) |
| V8 | CLAUDE.md: no classes outside Nest constructs | `createZodDto` DTO classes are required by Nest Swagger and count as Nest constructs |
| V9 | CLAUDE.md: "short-lived signed URL" allowed for private photos. Assignment: gone within 2 s, refused by direct link | No presigned photo URLs reach a browser; every photo request is checked |
| V11 | Assignment quotes two interface phrases in Russian; CLAUDE.md asks for Russian UI copy | By the submitter's instruction of 2026-12-01 the interface is English, with the same grouping, plural forms and number grouping. Not listed in the README, also by instruction |
| V10 | CLAUDE.md: "web validates `NEXT_PUBLIC_*` separately" | Web is same-origin, so there are no public variables; the public schema is empty and strict |

## 3. Assumptions (all go to README → decisions)

| ID | Gap | Default chosen |
| --- | --- | --- |
| G1 | "200 readers at once" | 200 open keep-alive clients, each 1 request per 1 s ± 50 %, no synchronized start. Saturation (no think time) is also measured and printed as information, not a budget |
| G2 | "users with 200–2 000 followees" for all 50 000 would be ~10–50 M rows and cannot fit 1 GB / 60 s | Active cohort: 200 readers with exactly 2 000, ~1 000 users log-uniform 200–2 000; everyone follows the 50k author; the rest follow ≤ 5 others. Cohort grows if disk and time allow |
| G3 | P3 "reaches feeds" | Feed API of the follower returns the post (sampled) **and** a set-based check with the same predicate confirms all 50 000; worst of both |
| G4 | P4 "likes and unlikes" | 50/50 mix, distinct users, `PUT`/`DELETE` (idempotent, so nginx may retry on a dead copy) |
| G5 | 1 GB "on disk" | Postgres volume (incl. WAL) + MinIO volume after loading |
| G6 | Worker memory | Sum of RSS of all processes in the container, sampled every 50 ms, plus `VmHWM`; the larger |
| G7 | Language | English everywhere: web UI, demo and bench data, docs. Only the assignment is Russian (see V11) |
| G8 | Anonymous access | None, except auth and health; every post read needs a login |
| G9 | Blocked or invisible object | `404 NOT_FOUND`, identical to a missing one |
| G10 | Private accounts in search | Profile header is findable; posts are not. Blocked pairs do not find each other |
| G11 | Going private | Current followers stay approved. Going public approves pending requests |
| G12 | Celebrity threshold | Not used: every post is pushed to its followers, and posts not yet distributed are read from the `pending` branch (README "Fan-out") |
| G13 | New follow: old posts | Appear in the feed: latest 100 synchronously, remainder by job. Unfollow hides at once (read check), cleanup by job |
| G14 | Comments | Newest first, not editable or deletable (not asked). The count is global; comments by a blocked pair are filtered from the list |
| G15 | Notification grouping | like/comment: (recipient, type, post); follow: (recipient, UTC day); follow request: one per recipient. Own actions do not notify |
| G16 | Unread | Number of groups with a visible event after `read_at`. Opening the list marks what was shown |
| G17 | Photos before publish | A post may only use own, unattached, `ready` photos; the composer waits for readiness. Unattached photos are purged after 24 h |
| G18 | Sizes | WebP widths 360 / 720 / 1280; no upscaling beyond the source |
| G19 | Photo caching | `private, max-age=1, must-revalidate` + strong ETag, so revocation holds within 2 s; avatars immutable and long-cached |
| G20 | Originals | Kept private; only the owner's export contains them. Served sizes are stripped of EXIF |
| G21 | Export contents | JSON lines for posts, comments, likes + photos. For likes on others' posts: post id and time only, never content |
| G22 | Export link | HMAC token, 5 min, **and** the owner's session; archive removed after 24 h; one active export per user |
| G23 | Registration enumeration with no mail service | `202` in both cases, same work done (argon2 both ways). A register-then-login probe remains; bounded by limits and documented |
| G24 | Redis down: limiter | Per-process in-memory, effective limit up to ×3 during the outage |
| G25 | Redis down: sockets | Cross-copy events lost; clients get `realtime.degraded` from their own copy and poll (feed-new, visible-ids check every 1.5 s) |
| G26 | Socket payloads | Hints only (ids and counters), no content; content comes from REST with checks |
| G27 | HEIC | `libheif-js` (wasm, no system packages) in the baseline; native libheif only if P7 shows the need |
| G28 | Auth transport | httpOnly cookies only. The bench mints tokens with its own stack's secret instead of 50 000 logins |
| G29 | Page size | Default 20, max 50 |
| G30 | Deleted posts | `deleted_at` in the request; rows and files purged by job |
| G31 | Extra services in compose | One-shot `migrate` (migrations, bucket, seed) besides the listed ones |
| G32 | Limits beyond the list | Uploads, export and follows get a limit too (abuse cases); same env pattern |
| G34 | Official MinIO images are no longer published | Community build `pgsty/minio`, pinned tag |
| G35 | Toolchain versions | Node 24, pnpm 12, TypeScript 5.9, NestJS 11, Prisma 7, Next 15.5, ESLint 9: the newest lines all peer dependencies accept |
| G33 | Extra libraries | `jose`, `cookie-parser`, `helmet` (sessions and headers), `@tanstack/react-virtual` (DOM budget), `openapi-typescript`/`openapi-fetch` (generated client), `lighthouse` (P10). No others beyond the stack without a requirement |

## 4. Architecture

### Folders

| Path | Purpose |
| --- | --- |
| `apps/api/src/{config,common,infra}` | env; guards/filters/pipes/interceptors; prisma, pg, redis, bullmq, minio factories |
| `apps/api/src/modules/{auth,profiles,graph,posts,feed,likes,comments,search,notifications,media,exports,realtime,health}` | each: module, controller, service, `domain/`, `dto/`, `repo/` |
| `apps/worker/src/modules/{outbox,fanout,photos,notifications,exports,counters,cleanup}` | processors, reconciler, sweepers |
| `apps/web/app`, `apps/web/pages/README.md` | Next route files only; note that keeps Next off the FSD `pages` layer |
| `apps/web/src/{app,pages,widgets,features,entities,shared}` | FSD layers; generated client in `shared/api` |
| `packages/shared/src/{schemas,errors,visibility,cursor,limits,ids}` | pure rules and zod schemas, no IO |
| `packages/db` | Server-side code shared by api and worker: Prisma schema, SQL migrations, visibility SQL, outbox and queues, Redis handle, seed |
| `bench/` | data generator, 10 processes, report, results JSON |
| `infra/{nginx,docker}`, `docker-compose.yml`, `docker-compose.{bench,test}.yml` | proxy config, Dockerfiles, stacks |
| `scripts/`, `docs/` | checks and smoke; `BUGS_FOUND.md`, `SECURITY-TESTS.md` |

### Data flow

| From → to | What |
| --- | --- |
| browser → nginx | Single origin: `/` → web, `/api`, `/docs`, `/socket.io` → api ×3 (least_conn, websocket only, so no sticky sessions) |
| web (SSR) → nginx → api | First feed page with the user's cookies |
| api → Postgres | One `pg` pool shared by raw SQL and Prisma (`adapter-pg`); one counting point for query tests. Change + outbox row in the same tx |
| api → Redis | Limiter (Lua), card cache, socket adapter, best-effort enqueue after commit |
| api → MinIO | Upload is streamed through; photos and exports leave through nginx `X-Accel-Redirect` after the check |
| worker ← BullMQ / outbox | Job id = outbox key; effect guarded by a Postgres lease |
| worker → Redis emitter → api → sockets | Hints only |

### Data model core

| Table | Keys and purpose |
| --- | --- |
| `posts` | `id bigint` = ms since epoch `<< 22` \| sequence, from a DB default; `published_at` generated from `id`; `fanout` `pending/pushed/pull`; partial index on `pending`; index `(author_id, id desc)` where not deleted |
| `follows`, `follow_requests`, `blocks` | PK `(follower, followee)` + reverse index; approved rows only in `follows`; follow/accept/block serialize on a pair advisory lock |
| `feed_entries` | PK `(user_id, post_id)` = uniqueness **and** feed order; `author_id` for the read check |
| `likes` | PK `(post_id, user_id)`; `(post_id, created_at desc)`; `(user_id, post_id)` for export |
| `post_counters`, `counter_deltas`, `user_counters` | `CHECK (>= 0)`; see below |
| `notification_groups`, `notify_state` | one row per group; emit throttle |
| `outbox`, `photos`, `exports`, `refresh_tokens` | jobs; files; token families |

### Fan-out

| Topic | Design |
| --- | --- |
| Read | `feed = feed_entries(viewer) ∪ pending posts of followees ∪ pull posts of followees`, dedup by id, keyset `id < cursor`, each row re-checked against follows, blocks, deletion in the same statement |
| Why complete | A committed post is in the `pending` branch at once, so the feed does not depend on worker or Redis; they only make it cheaper |
| Push | `INSERT … SELECT` from `follows` by follower-id chunks, `ON CONFLICT DO NOTHING`, then `fanout = 'pushed'` in the same tx as the last chunk |
| Pull | Not built: push was enough (P3 317 ms) |
| Own post | Entry written in the publish tx |
| No delay to others | Publishing writes one row and one outbox job; the copies are made later in short chunks by `FANOUT_CONCURRENCY` parallel jobs |
| Baseline | Push to everyone, one queue; hybrid arrives as O2 |
| Follow during fan-out | Follow backfill and fan-out are both idempotent on the same PK |
| New-post pill | `GET /feed/new?after=<top>` with a 5 s overlap below `top`, dedup by id on the client; covers a post that committed late with an earlier timestamp |

### Caches

| Key | Contents | TTL | Invalidation | Why it never shows too much |
| --- | --- | --- | --- | --- |
| `card:{postId}:{ver}` (Redis) | Not built: feed p95 is 9 ms without it | – | – | – |
| `rl:*` (Redis) | Limiter counters | window | expiry | No content |
| Photo in browser | WebP | 1 s + ETag | revalidation runs the visibility check | Within 2 s |
| Query cache (web) | Pages of the feed | session | socket hints; polling when degraded | Hint removes author/post; recheck of visible ids |

If O10 shows no gain it is reverted and logged; Redis then holds limiter, adapter and queues only. A search-candidate cache is tried under the same rule inside O5's measurements, with blocks re-checked in SQL.

### Counters

| Topic | Design |
| --- | --- |
| Baseline | `UPDATE … SET like_count = like_count ± 1` in the same tx as the row that actually changed |
| O3 | Each api copy groups likes for a few ms into one tx: `INSERT … ON CONFLICT DO NOTHING RETURNING` / `DELETE … RETURNING`, plus one `counter_deltas` row per post; response sent after commit |
| Read | `base + sum(pending deltas)` in one snapshot: exact, independent of the worker |
| Roll-up | Worker every 500 ms under an advisory lock, all visible deltas of a post in one statement. A visible unlike delta implies a visible like delta, so base never goes negative |
| Follow counters | Updated in tx, rows locked in user-id order |
| Reconciler | Periodic recompute in one repeatable-read snapshot; a mismatch is fixed by a correction delta and logged |

### Notifications

| Topic | Design |
| --- | --- |
| Row | One `notification_groups` row per group; actors are **derived** from `likes` / `comments` / `follows` |
| Count | exact like counter − self − (recipient's blocked pairs ∩ likers, by PK probe). Unlike and block take effect with no event |
| Once | Nothing is counted by a job, so a repeated job cannot count twice |
| Sort key | `last_event_at`, touched by a job with key `notif:like:{post}:{second}` → ≤ 1 row/s per post |
| Emit | Sweeper claims `notify_state` rows with `last_emit_at < now() − 1 s` via `UPDATE … RETURNING`, so ≤ 1/s across workers, and the last change is always sent |

### Outbox → BullMQ → reconciler

| Step | Design |
| --- | --- |
| Write | Row in the tx of the change; unique `dedupe_key` |
| Dispatch | api enqueues after commit (best effort); reconciler every 500 ms enqueues anything not done and not recently dispatched |
| Run | Lease in Postgres (10 s + heartbeat); duplicate delivery finds the lease or `done_at` and exits |
| `kill -9` | Lease expires, row is dispatched again; handlers resume by chunk or overwrite the same key |
| Retry | Exponential backoff, `attempts` in Postgres; after the maximum → `failed`, visible in health and logs |
| `FLUSHALL` | Jobs vanish, outbox rows do not; next reconciler pass restores them |

### Redis down

| Use | Behavior |
| --- | --- |
| All clients | No offline queue, `REDIS_COMMAND_TIMEOUT_MS` (500), circuit breaker open for 1 s, then one trial command |
| Limiter | In-memory per process (G24) |
| Card cache | Not built |
| Socket adapter | Local sockets only; degraded flag and polling (G25) |
| BullMQ | Worker runs the outbox directly (V4) |
| Enqueue from api | Skipped; the row is already in the outbox |
| Emit throttle | In Postgres, unaffected |

## 5. Env table

`S` = sensitive (required, no default in code).

| Name | Purpose | S | Default | Used by |
| --- | --- | --- | --- | --- |
| `NODE_ENV` | Mode | n | `development` | all |
| `LOG_LEVEL` | Log level | n | `info` | api, worker |
| `PUBLIC_ORIGIN` | Public URL, Origin check, CORS allowlist | n | `http://localhost:8080` | api, web, nginx |
| `NGINX_PORT` | Published port | n | `8080` | compose |
| `API_PORT` / `WEB_PORT` | Internal ports | n | `3000` / `3001` | api, web, nginx |
| `API_INTERNAL_URL` | SSR → nginx | n | `http://nginx` | web |
| `EDGE_SUBNET` | nginx↔api network; the only trusted proxy | n | `172.31.250.0/24` | compose, api |
| `POSTGRES_USER` / `POSTGRES_DB` | Database | n | `feed` / `feed` | compose |
| `POSTGRES_PASSWORD` | Database password | y | — | compose |
| `DATABASE_URL` | Connection | y | — | api, worker, migrate |
| `DB_POOL_MAX` | Pool per process | n | `10` | api, worker |
| `REDIS_URL` | Redis | n | `redis://redis:6379` | api, worker |
| `REDIS_COMMAND_TIMEOUT_MS` | Fail fast | n | `50` | api, worker |
| `MINIO_ENDPOINT` / `MINIO_BUCKET` | Object storage | n | `http://minio:9000` / `feed` | api, worker, nginx |
| `MINIO_ROOT_USER` / `MINIO_ROOT_PASSWORD` | Storage credentials | y | — | compose, api, worker |
| `JWT_ACCESS_SECRET` | Access token key | y | — | api |
| `REFRESH_TOKEN_PEPPER` | Refresh token hashing | y | — | api |
| `EXPORT_LINK_SECRET` | Export link HMAC | y | — | api |
| `ACCESS_TTL_SEC` / `REFRESH_TTL_DAYS` | Token lifetimes | n | `900` / `30` | api |
| `COOKIE_SECURE` | Secure cookies | n | `false` (http demo) | api |
| `ARGON2_MEMORY_KIB` / `ARGON2_TIME` | Password hashing | n | `19456` / `2` | api, seed |
| `RL_LOGIN_IP_MAX` / `_WINDOW_SEC` | Login per IP | n | `30` / `60` | api |
| `RL_LOGIN_IP_EMAIL_MAX` / `_WINDOW_SEC` | Login per IP + email | n | `5` / `60` | api |
| `RL_REGISTER_IP_MAX` / `_WINDOW_SEC` | Registration per IP | n | `10` / `60` | api |
| `RL_POSTS_MAX` / `_WINDOW_SEC` | Posts per user | n | `10` / `60` | api |
| `RL_LIKES_MAX` / `_WINDOW_SEC` | Likes + unlikes per user | n | `120` / `60` | api |
| `RL_COMMENTS_MAX` / `_WINDOW_SEC` | Comments per user | n | `30` / `60` | api |
| `RL_SEARCH_MAX` / `_WINDOW_SEC` | Search per user | n | `120` / `60` | api |
| `RL_UPLOADS_MAX` / `_WINDOW_SEC` | Uploads per user | n | `30` / `60` | api |
| `RL_FOLLOWS_MAX` / `_WINDOW_SEC` | Follow actions per user | n | `60` / `60` | api |
| `RL_EXPORTS_MAX` / `_WINDOW_SEC` | Exports per user | n | `3` / `3600` | api |
| `UPLOAD_MAX_BYTES` | 10 MB | n | `10485760` | api, nginx |
| `UPLOAD_MAX_PIXELS` | Bomb limit | n | `50000000` | api, worker |
| `FANOUT_PULL_THRESHOLD` | Not built (see G12) | – | – | – |
| `FANOUT_CHUNK` / `FANOUT_CONCURRENCY` | Push chunking | n | `5000` / `4` | worker |
| `LIKE_BATCH_MS` | Group-commit window (added in O3) | n | `5` | api |
| `COUNTER_ROLLUP_MS` | Roll-up period (added in O3) | n | `500` | worker |
| `OUTBOX_POLL_MS` / `OUTBOX_LEASE_SEC` / `OUTBOX_MAX_ATTEMPTS` | Reconciler | n | `500` / `10` / `10` | worker |
| `NOTIFY_MIN_INTERVAL_MS` | Socket throttle | n | `1000` | worker |
| `PHOTO_CONCURRENCY` / `SHARP_CONCURRENCY` | Memory bound | n | `3` / `1` | worker |
| `EXPORT_CONCURRENCY` / `EXPORT_LINK_TTL_SEC` / `EXPORT_RETENTION_HOURS` | Export | n | `1` / `300` / `24` | api, worker |
| `CARD_CACHE_TTL_SEC` | Not built: Postgres answers inside the budgets | – | – | – |
| `SEED_ENABLED` | Seed on start | n | `true` | migrate |
| `SEED_PASSWORD` | Demo logins (README) | y | — | migrate |
| `BENCH_PROJECT` / `BENCH_PORT` / `BENCH_CPUS` | Bench stack; CPUs = number of logical CPUs for it | n | `feed-bench` / `8090` / `4` | bench |

Bench overrides only: every `RL_*_MAX` raised, `BENCH_*`, pinned CPUs and memory. Cross-stack tests keep real limits, except load tests, whose overrides live in `docker-compose.test.yml`.

## 6. Threat model

Assets: credentials and sessions, private posts and photos, exports, social graph, counter truth, availability.
Attackers: anonymous; signed-in stranger; blocked user; ex-follower; someone who knows a victim's email; malicious uploader; co-located flooder.

| # | Abuse case | Defense | Planned test |
| --- | --- | --- | --- |
| T1 | Tampered, `alg:none`, expired token | Fixed alg, signature and exp checks | `adv/tokens.adv.spec.ts` |
| T2 | Reused rotated refresh | Family revocation | `adv/tokens.adv.spec.ts` "reuse revokes the family" |
| T3 | Lock a victim out by email | Keys: IP, IP + email; never email alone | `adv/lockout.adv.spec.ts` "500 wrong; victim logs in first try from another IP" |
| T4 | Enumeration by login or registration | Same shape, same hashing work | `adv/enumeration.adv.spec.ts` (shape + timing medians) |
| T5 | Flood; parallel burst over 3 copies | Atomic shared limiter; 429 + `Retry-After` | `stack/limiter.stack.spec.ts` |
| T6 | Spoofed `X-Forwarded-For` | nginx overwrites; api trusts `EDGE_SUBNET` only | `stack/client-ip.stack.spec.ts` (attacker containers with own IPs) |
| T7 | Limiter during Redis outage | In-memory, no 500 | `adv/limiter-no-redis.adv.spec.ts` |
| T8 | Forgotten guard on a route | Global guard, explicit public list | `adv/route-sweep.adv.spec.ts` |
| T9 | IDOR: private post, comments, likes, photo, export | Visibility predicate; owner checks; 404 | `adv/private-content.adv.spec.ts` |
| T10 | Acting on another's object: post delete, request accept, photo attach | Ownership in the SQL `WHERE` | `adv/ownership.adv.spec.ts` |
| T11 | Mass assignment, `__proto__` | Strict zod | `adv/input.adv.spec.ts` |
| T12 | SVG/HTML/PHP renamed, wrong type, polyglot | Magic bytes; re-encode; nosniff | `adv/uploads.adv.spec.ts` |
| T13 | 10 MB + 1 byte, pixel bomb, truncated image | Stream abort 413; header pixel check; failed status with a code | `adv/uploads.adv.spec.ts` |
| T14 | File swap after validation, `../` name | No client-writable URL; random keys; names ignored | `adv/uploads.adv.spec.ts` "same id cannot be rewritten" |
| T15 | EXIF GPS leak | Stripped in served sizes | `wint/photos.int.spec.ts` "no EXIF" |
| T16 | Socket without auth, with a foreign room, after revocation | Cookie auth at handshake + Origin check; server-chosen rooms; expiry disconnects | `adv/sockets.adv.spec.ts` |
| T17 | CSRF | `SameSite=Lax` + Origin check on mutations | `adv/csrf.adv.spec.ts` |
| T18 | Injection in search, stored XSS | Parameters, escaped wildcards; React escaping, CSP | `adv/input.adv.spec.ts`; `int/search.int.spec.ts` "wildcards are literal" |
| T19 | Error leaks | One filter, one schema | `adv/input.adv.spec.ts` |
| T20 | Export link shared or replayed | Owner session + expiry | `adv/private-content.adv.spec.ts` "foreign export link" |
| T21 | Cursor tampering | zod-checked; visibility always applied | `adv/input.adv.spec.ts` "bad cursor → 400" |

## 7. Test plan

| Level | Scope | Runs |
| --- | --- | --- |
| Unit | visibility, cursors, ids, graph transitions, limiter maths, magic bytes, image headers, plural forms, like-batch collapse, report | every commit |
| Integration | Nest app + worker on real Postgres, Redis, MinIO | every commit from B2 |
| Query count | feed, profile, comments, notifications at 5/20/50 | every commit from B4 |
| Adversarial (single node) | section 6, I1, I3 (5k), I6, I7 | every commit from B3, growing |
| Cross-stack | I1–I6, limiter, client IP, sockets | CI from B9; 50k sizes also in the final run |
| E2E | exactly D9–D13; 375 px, `retries: 0`, `--repeat-each=3` before commit | CI from B9 |
| Bench | 10 processes | locally, not a CI gate |
| Mutation | auth guard, visibility, a zod validator, like unique, limiter, magic bytes, recorded in `docs/SECURITY-TESTS.md` | Z |

Rules: no sleeps, no `.skip`, own data per test, races looped ×10, polling with timeouts, `recount()` at the end of counter tests.

## 8. Commit plan

Each block: branch `devN`, one commit, CI green (Linux), fast-forward to `main`.

| # | Block | Contents |
| --- | --- | --- |
| 1 | B1 | Workspace, env schemas, `.env.example`, compose skeleton, `packages/shared` skeleton, README skeleton with the Linux note, CI |
| 2 | B2 | Schema, migrations, constraints, indexes, visibility SQL, seed |
| 3 | B3 | Error schema, OpenAPI, auth, limiter, profiles, follow/requests/block, `adv` helpers |
| 4 | B4 | Posts, feed, likes, comments, search, query-count tests |
| 5 | B5 | Outbox, dispatcher, reconciler, Redis-less mode, fan-out (push to all), notifications |
| 6 | B6 | Photos, media, export, Socket.IO + adapter, seed photos |
| 7 | B7 | Web shell, generated client + CI diff, auth, feed, pill, virtualization, Back |
| 8 | B8 | Web profile, post, composer, comments, notifications, search, export, privacy, blocks |
| 9 | B9 | nginx + api ×3 + full compose, cross-stack suite, 5 e2e |
| 10 | B10 | `pnpm bench`, baseline numbers committed |
| 11… | O1–On | One commit per bottleneck the baseline shows, biggest first; about five expected, more only if a process still misses its budget. A process that already passes gets a journal entry and no commit |
| last | Z | README completion, acceptance run, mutation check |

Revised during B10 (agreed with the submitter): the fixed list O1–O10 is dropped. The matrix rows that name a particular O-block mean "the optimization commit for that process". Candidates, chosen only if measurement supports them: feed query (P1, P2), hybrid fan-out (P3), like batching (P4), notification coalescing (P5), search structure (P6), photo pipeline (P7), export (P8), Redis breaker (P9), web (P10). The card cache is not planned. A change without a measurable gain is still logged and reverted.

**Baseline is straightforward, not broken.** It is correct (all invariant tests pass at CI sizes) and has no N+1, since the query-count tests are in CI from B4. It lacks: hybrid fan-out, like batching, coalescing, the search term table, tuned photos, the breaker, the card cache. The pending branch of the feed read is there from B5, because correctness without Redis needs it.

## 9. Progress checklist

- [x] Plan approved
- [x] Remote available
- [x] B1 scaffold + CI
- [x] B2 database
- [x] B3 api core I
- [x] B4 api core II
- [x] B5 outbox, fan-out, notifications
- [x] B6 photos, export, realtime
- [x] B7 web I
- [x] B8 web II
- [x] B9 full stack, cross-stack, e2e
- [x] B10 bench + baseline
- [x] O1 feed query (P1, P2)
- [x] O2 batched likes, coalesced notification jobs (P4, P5)
- [x] O3 per-request cost (P4)
- [x] O4 search tables, no JIT (P6)
- [x] O5 photos (P7: 4.6 s)
- [x] Review findings (nginx, search refresh, publish order, queue stall, names, storage, JPEG memory): `docs/BUGS_FOUND.md` 1–14
- [x] O6 likes: prepared statement, one count per post, compressed log (P4: 110 → 33 ms, budget 30)
- [x] O7 photos: streamed uploads, fastest WebP effort, memory returned sooner (P7 passes: 2.5 s, 282 MB, baseline JPEG)
- [x] O8 exports rest between batches (P8 passes)
- [x] O9 shorter like window: no gain, reverted
- [ ] P4 (33 ms; 488 ms during the kill) and P9 (after Redis returns) over budget, see README "Budgets"
- [x] HEIC decoded natively: 24 MP accepted, 20 × 12 MP in 12.7 s and 281 MB (budget 3 s missed); over 25 MP, and PNG and progressive JPEG over 12.5 MP, are refused
- [ ] Z README + acceptance: README done; the mutation check and the 15 acceptance checks were skipped by the submitter's decision

The acceptance results below are therefore not filled in.

| Acceptance | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Result | – | – | – | – | – | – | – | – | – | – | – | – | – | – | – |
