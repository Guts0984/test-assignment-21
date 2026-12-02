# CLAUDE.md — standing rules for this repo

## Priority (highest wins)
1. `ASSIGNMENT.md` (Russian) — every requirement, no exceptions.
2. Approved `plan.md`.
3. This file.
4. Your own defaults.
Log every conflict in plan.md → "Deviations".

## Language
Only ASSIGNMENT.md is Russian. Code, comments, commits, plan.md, README, docs, tests, error codes/messages: English. Web UI: the Russian strings the assignment quotes, Russian copy elsewhere, correct plural forms.

## Platforms
The assignment wants Linux and macOS (Docker Desktop, 4 CPUs, 8 GB). The author has no Mac: check on Docker Engine and on Docker Desktop for Linux, use nothing that only works on Linux without a fallback, and say in the README what was not run on macOS.

## Stack
Fixed by the assignment: Postgres 16 + Prisma (raw SQL for locks, constraints, special indexes, heavy queries), Redis 7 (Socket.IO adapter, caches, limiter counters), BullMQ, NestJS + `@nestjs/swagger` + `@nestjs/websockets`, Next.js 15 App Router + React 19 + TanStack Query + React Hook Form + Tailwind, MinIO, Vitest, Playwright, docker compose (`postgres`, `redis`, `api` ×3, `nginx`, `worker`, `web`, `minio`). Defaults where silent: pnpm workspaces, TypeScript strict. Add nothing the assignment does not need.

## Paradigm
- Classes only for Nest constructs (modules, controllers, providers, guards, interceptors, pipes, filters, gateways, processors). Thin: wire deps, delegate to pure functions.
- Everything else functional: no `class`, `this`, inheritance. `readonly`, `as const`, spreads. Side effects at the edges, injected via `createX(deps) => ({...})`.
- Expected failures are `Result<T, E>` values; throw only for programmer errors.
- Named exports only, except Next route files and tool configs that require default exports (thin wrappers; not a deviation). No folder-wide barrels except FSD public APIs.
- `strict`, no `any`, no `!`, no `@ts-ignore` without a reason. zod at every boundary; infer types from schemas.

## Frontend: FSD inside Next.js
- Root `apps/web/app/` holds only route files that compose pages from `src/pages`. FSD layers live in `apps/web/src/{app,pages,widgets,features,entities,shared}`. Add an empty `apps/web/pages/README.md`.
- Import only downward, never sideways; slices only via `index.ts`. Enforce with `steiger` or `eslint-plugin-boundaries`; violations fail lint.
- Rules live in pure functions in `model/`/`lib/` or `packages/shared`. The API client is generated from OpenAPI into `shared/api` by a script; never hand-edited.
- Performance is a requirement: virtualized feed (≤ 1 500 DOM nodes at 1 000 posts), feed page JS ≤ 170 KB gzip, Lighthouse mobile ≥ 90, `srcset`/`sizes` for the three WebP sizes, back-navigation restores position from the query cache with no request.

## Backend layout (`apps/api`, `apps/worker`)
```
src/config/env.ts           only reader of process.env
src/modules/<domain>/       *.module|controller|service.ts (thin), domain/ (pure), dto/ (zod), repo/ (data access), *.spec.ts
src/common/                 guards, filters, interceptors, pipes
src/infra/                  prisma, raw pg, redis, bullmq, minio factories
```
Files stay under ~200 lines, one reason to change. `domain/` is testable without Nest, db or Redis.
`packages/shared`: zod schemas, error schema, visibility rules, feed cursor encode/decode, limits constants. No IO, no framework code. Rules exist in exactly one place.

## Known integration points (solve, don't work around)
- **OpenAPI from zod:** `nestjs-zod` (or equivalent) generates DTO classes from shared schemas. One shared error schema with a stable `code`, declared on every endpoint. No hand-written response types. CI regenerates the client and fails on diff.
- **Vitest + Nest decorators:** `unplugin-swc` in api/worker Vitest configs.
- **Socket.IO ×3 behind nginx:** Redis adapter; nginx `ip_hash` or websocket-only transport. With Redis down, cross-copy events are lost: clients refetch on reconnect and fall back to polling, so state is never wrong.
- **BullMQ without Redis:** every job originates in a Postgres outbox row written in the same transaction as the change; a dispatcher enqueues it; a reconciler re-enqueues anything unfinished after Redis returns. Job IDs are deterministic, handlers idempotent.
- **HEIC:** sharp's prebuilt binaries don't decode HEIC. Build libvips/libheif into the worker image or decode with a separate library; test with a real HEIC fixture.
- **Worker memory:** `sharp.cache(false)`, bounded `sharp.concurrency` and job concurrency; streams, never whole files in memory. Export streams rows (cursor) into a zip stream to MinIO multipart upload.

## Correctness rules
- **Postgres is the truth; Redis is disposable.** Every read path works with Redis empty or down: cache miss → Postgres, never an error, never a wrong answer. Prove with tests.
- **Visibility** (private accounts, blocks both ways) is one function in `packages/shared` plus one SQL predicate, used by feed, profile, search, comments, notifications, sockets, photos and export. Caches store data that is re-checked against visibility at read time, or are keyed/invalidated so a stale entry cannot outlive 2 s.
- **Feed:** order by `(published_at, id)`, keyset cursor, never OFFSET. No duplicates or gaps under concurrent inserts.
- **Fan-out:** deterministic and idempotent (unique `(follower_id, post_id)`, `ON CONFLICT DO NOTHING`); large authors don't block normal ones (separate queue or pull path). Re-check follow/visibility at read time so unfollows mid-fan-out never leak.
- **Counters:** unique constraints make repeat likes no-ops; deltas apply only when a row actually changed; `CHECK (count >= 0)`; hot counters may aggregate deltas but a reconciler recomputes from tables.
- **Notifications:** one row per (recipient, type, target) group; actors derived or stored without 10 000 rows; unlike removes the actor; blocked users never appear; socket emit throttled to ≤ 1/s per recipient; unread count exact.
- Raw SQL with explicit locks/constraints wherever Prisma can't guarantee correctness. Every state change is idempotent and safe to retry.

## Security baseline
- Passwords argon2id. Short-lived access token + rotating refresh with reuse detection (revokes the family). Web uses httpOnly `SameSite=Lax` cookies + Origin check on mutations. Constant-time secret comparisons. Generic auth errors; no user enumeration on login, registration or password flows.
- **No lockout by email.** Someone who only knows a victim's email must never be able to block that victim's login by spamming wrong passwords. Login limits are keyed by client IP and by (client IP + email), never by email alone; any per-account protection is a delay/CAPTCHA-free slowdown that the real owner from another IP does not feel. Same for registration and password reset.
- **Rate limits (mandated):** login, registration, posts, likes, comments per minute, search. Every limit and window is in `.env`. Authenticated actions are keyed by user, anonymous ones by real client IP. Atomic Redis ops (Lua or INCR+EXPIRE), shared across all three api copies. Redis down → fall back to a per-process in-memory limiter (documented: effective limit up to ×3 during the outage); never a 500. `429` with `Retry-After` and the shared error schema.
- **Client IP:** nginx overwrites `X-Forwarded-For`/`X-Real-IP` with `$remote_addr`; api trusts the header only from the nginx network. Spoofed headers neither bypass a limit nor block a victim.
- **Bench vs limits:** `pnpm bench` runs its own stack with loose limit overrides; the demo stack and the adversarial suite use realistic limits.
- **Uploads:** ≤ 10 MB enforced at nginx and api (stream, abort early → 413). Type decided by magic bytes, never by extension or `Content-Type`; only JPEG/PNG/HEIC; reject SVG, HTML, polyglots and renamed files. Pixel-count limit against decompression bombs. Strip EXIF/GPS. Random object keys, never user filenames. Serve `image/webp` with `X-Content-Type-Options: nosniff` and cache headers. Photos of private posts only via a visibility check or short-lived signed URL. Export links short-lived and owner-only.
- Parameterized queries only. Body-size and content-type limits, Helmet headers, CORS allowlist from env. `__proto__`/extra fields rejected by strict zod. Never log secrets, tokens or passwords. Never return 500/stack/SQL: one global filter maps everything to the shared error schema.

## Environment
- `.env.example` lists every variable with a comment and safe placeholder; committed. `.env` gitignored.
- Each app has `src/config/env.ts`: zod schema, `safeParse`, readable error, exit on failure; defaults only for non-sensitive values; secrets required; one frozen `env`. Web validates server-only and `NEXT_PUBLIC_*` separately.
- Compose, tests and bench read the same `.env` (bench applies documented overrides).

## Testing
Tests exist to find bugs; a test that can't fail is worthless. Follow `.claude/skills/adversarial-testing/SKILL.md`.
- Unit: pure domain functions with edge cases. Integration: Nest app on real Postgres + Redis, no mocks.
- SQL-query-count tests for feed, profile, comments, notifications at page sizes 5/20/50: count is constant (feed ≤ 3).
- **E2E: few and solid.** Exactly the 5 journeys the assignment lists, plus at most one smoke. Zero flakiness is a requirement: no fixed sleeps, `retries: 0`, must pass `--repeat-each=3` before commit. Details in the skill.
- No `.skip`, `.only`, sleeps (poll with timeouts). Each test creates its own data; parallel-safe.

## Bench and optimization journal
- `pnpm bench` creates its data (≤ 60 s, ≤ 1 GB) on a separate compose project, runs all 10 processes, prints process | p50 | p95 | budget | result, exits non-zero on any miss. Never touches the demo db.
- Baseline = straightforward version, committed with its numbers. Then one optimization per commit, each with before/after numbers, bottleneck, how it was found (`EXPLAIN (ANALYZE, BUFFERS)`, profile, query count), change, and cost (memory, writes, complexity, freshness). No-gain optimizations are logged and reverted in their own commit.
- Bench is not a CI gate (CI hardware differs); the final run on the target spec must be all-green.

## CI
`.github/workflows/ci.yml` from commit 1, triggered on push to every branch. Jobs: frozen-lockfile install, typecheck, lint (incl. FSD boundaries), regenerate OpenAPI client + `git diff --exit-code`, unit, integration (Postgres/Redis services), query-count tests, build, and once they exist: compose + adversarial cross-stack + Playwright. Linux runners only. Cache pnpm store. Run the same commands locally before each commit.

## Git and CI loop
- `origin` must exist with push rights; if not, that's a true blocker.
- One block = one commit = one branch: `git switch -c devN main`, commit (Conventional Commits; body lists contents and what tests prove), `git push -u origin devN`.
- Watch in the background: `gh run watch <id> --exit-status` (run_in_background). Meanwhile start block N+1 locally on `dev(N+1)` branched from `devN`; don't push it until `devN` is merged.
- Red: read only the failure (`gh run view <id> --log-failed | tail -n 80`), fix, `git commit --amend`, `git push --force-with-lease`, rebase `dev(N+1)`, watch again. Amending keeps every commit on `main` green, as the assignment requires.
- Green: `git switch main && git merge --ff-only devN && git push origin main`; confirm the `main` run is green.
- Never force-push `main`. Never commit `.env`, secrets, `node_modules`, bench data.

## Working rules
- Run it. Never claim something works without executing it and reading the output.
- After approval, don't ask questions: decide, log in plan.md Assumptions (and later the README decisions section), continue. Stop only for a true blocker.
- No stubs or TODOs for assignment requirements; no `console.log`, commented-out code or dead files.
- Keep plan.md current; it is the memory of this job if context resets.

## Usage economy
- Read files in targeted ranges; `grep`/`rg` before opening; don't re-read files you just wrote.
- Pipe noisy output: `2>&1 | tail -n 40`, or grep for failures. Never dump full logs, lockfiles or generated code into context.
- While iterating run the narrowest test (`vitest run path -t name`); full suite only before commit.
- No subagents unless work is truly parallel and independent. Keep plan.md and docs terse: tables over prose.
