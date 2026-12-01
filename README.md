# Social feed

> Built and verified on Linux only. The assignment also asks for macOS (Docker Desktop); macOS was intentionally not targeted or tested, because the reviewer runs Linux.

Work in progress: see [plan.md](plan.md).

## Run

Requirements: Linux, Docker with Compose v2, Node.js 24, pnpm 12.

```bash
cp .env.example .env
pnpm install
pnpm infra:up      # postgres, redis, minio
pnpm build:libs
pnpm db:migrate
pnpm db:seed       # demo data, safe to repeat
pnpm typecheck
pnpm lint
pnpm test
pnpm build
pnpm check:client  # regenerates the web API client and fails on any difference
```

## Demo logins

Password for every account: the `SEED_PASSWORD` value in `.env` (`demo-password-123` in `.env.example`).

| Email | Nick | Notes |
| --- | --- | --- |
| user01@example.com | anna | follows the most people |
| user02@example.com | boris | has blocked `vera` |
| user07@example.com | zhanna | private account |
| user03@example.com … user50@example.com | see seed | every 7th account is private |
