# syntax=docker/dockerfile:1
# One file for the four application images: --target migrate | api | worker | web
FROM node:24-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH COREPACK_ENABLE_DOWNLOAD_PROMPT=0
WORKDIR /repo
RUN corepack enable && apt-get update -qq && apt-get install -qq -y --no-install-recommends openssl >/dev/null && rm -rf /var/lib/apt/lists/*

FROM base AS build
# Manifests first, so a source change does not reinstall the dependencies.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/worker/package.json apps/worker/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
COPY packages/db/package.json packages/db/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile --store-dir=/pnpm/store
COPY tsconfig.base.json ./
COPY packages packages
COPY apps apps
# The bench is not part of any image.
RUN pnpm build
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm --filter=@app/api deploy --prod --legacy --store-dir=/pnpm/store /out/api && \
    pnpm --filter=@app/worker deploy --prod --legacy --store-dir=/pnpm/store /out/worker && \
    pnpm --filter=@app/db deploy --prod --legacy --store-dir=/pnpm/store /out/db

FROM base AS runtime
ENV NODE_ENV=production
USER node

# One-shot: migrations, storage bucket and demo data.
FROM runtime AS migrate
WORKDIR /app
COPY --from=build --chown=node:node /out/db ./
CMD ["sh", "-c", "node_modules/.bin/prisma migrate deploy && node dist/seed/main.js"]

FROM runtime AS api
WORKDIR /app
COPY --from=build --chown=node:node /out/api ./
CMD ["node", "dist/main.js"]

FROM runtime AS worker
# Fewer allocator arenas: image work would otherwise keep much more memory resident.
ENV MALLOC_ARENA_MAX=2
WORKDIR /app
COPY --from=build --chown=node:node /out/worker ./
# The same flags as the worker's start script.
CMD ["node", "--max-old-space-size=128", "--max-semi-space-size=2", "dist/main.js"]

FROM runtime AS web
ENV HOSTNAME=0.0.0.0 PORT=3001
WORKDIR /app
COPY --from=build --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
CMD ["node", "apps/web/server.js"]
