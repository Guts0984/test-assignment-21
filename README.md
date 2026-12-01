# Social feed

> Built and verified on Linux only. The assignment also asks for macOS (Docker Desktop); macOS was intentionally not targeted or tested, because the reviewer runs Linux.

Work in progress: see [plan.md](plan.md).

## Run

Requirements: Linux, Docker with Compose v2.

```bash
cp .env.example .env
docker compose up --build
```

Then open <http://localhost:8080> (Swagger: <http://localhost:8080/docs>). Migrations, the storage
bucket and the demo data are created by the one-shot `migrate` service; there are no other steps.
The services are `postgres`, `redis`, `minio`, `migrate`, `api` ×3, `worker`, `web` and `nginx`.

## Tests

Requirements: Node.js 24 and pnpm 12, besides Docker.

```bash
cp .env.example .env
pnpm install
pnpm infra:up       # postgres, redis, minio for the local suites
pnpm check:client   # regenerates the web API client and fails on any difference
pnpm typecheck
pnpm lint
pnpm test           # unit, integration, query-count and adversarial suites
pnpm build

pnpm stack:up       # a second, throwaway stack on port 8180
pnpm test:stack     # nginx + api ×3 + worker ×2: kill -9, Redis outage, limits
pnpm --filter @app/web exec playwright install chromium
pnpm e2e            # the five journeys, 375 px screen, no retries
pnpm stack:down
```

Running the apps without containers: `pnpm infra:up && pnpm db:migrate && pnpm db:seed`.

## Demo logins

Password for every account: the `SEED_PASSWORD` value in `.env` (`demo-password-123` in `.env.example`).

| Email | Nick | Notes |
| --- | --- | --- |
| user01@example.com | anna | follows the most people |
| user02@example.com | boris | has blocked `vera` |
| user07@example.com | zhanna | private account |
| user03@example.com … user50@example.com | see seed | every 7th account is private |
