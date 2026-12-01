import { defineConfig } from 'vitest/config';

/** Runs against the compose test stack (`pnpm stack:up`): nginx, api ×3, worker ×2. */
export default defineConfig({
  test: {
    include: ['test/stack/**/*.spec.ts'],
    // Files kill containers, so they take turns.
    fileParallelism: false,
    testTimeout: 240_000,
    hookTimeout: 120_000,
  },
});
