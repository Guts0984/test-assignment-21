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
# Compiled code is kept in the container: a copy that comes back starts with less work.
ENV NODE_COMPILE_CACHE=/tmp/node-compile-cache
# Name lookups share this pool, half of it at most. While Redis is stopped its name does not exist,
# and Docker Desktop takes seconds to say so: with the default of 4, reconnecting to Redis kept new
# connections to Postgres waiting behind those lookups.
ENV UV_THREADPOOL_SIZE=16
CMD ["node", "dist/main.js"]

FROM runtime AS worker
# Native HEIC decoder: faster than the wasm one and its memory ends with its process.
USER root
RUN apt-get update -qq && apt-get install -qq -y --no-install-recommends libheif-examples >/dev/null && rm -rf /var/lib/apt/lists/*
USER node
# Fewer allocator arenas: image work would otherwise keep much more memory resident.
# Large buffers are mapped on their own and handed back as soon as they are freed.
ENV MALLOC_ARENA_MAX=2 MALLOC_MMAP_THRESHOLD_=262144 MALLOC_TRIM_THRESHOLD_=262144
# See the API above.
ENV UV_THREADPOOL_SIZE=16
WORKDIR /app
COPY --from=build --chown=node:node /out/worker ./
# The same flags as the worker's start script.
CMD ["node", "--max-old-space-size=128", "--max-semi-space-size=2", "dist/main.js"]

FROM runtime AS web
# Idle connections outlive nginx's (60 s), so nginx never reuses one that is being closed.
ENV HOSTNAME=0.0.0.0 PORT=3001 KEEP_ALIVE_TIMEOUT=75000
WORKDIR /app
COPY --from=build --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
CMD ["node", "apps/web/server.js"]
