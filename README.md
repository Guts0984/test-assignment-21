# Social feed

> Built and verified on Linux only. The assignment also asks for macOS (Docker Desktop); macOS was intentionally not targeted or tested, because the reviewer runs Linux.

Work in progress: see [plan.md](plan.md).

## Run

Requirements: Linux, Docker with Compose v2, Node.js 24, pnpm 12.

```bash
cp .env.example .env
pnpm install
pnpm infra:up      # postgres, redis, minio
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```
