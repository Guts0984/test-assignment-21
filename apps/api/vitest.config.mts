import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    globalSetup: ['test/global-setup.ts'],
    testTimeout: 30_000,
    hookTimeout: 60_000,
    projects: [
      { extends: true, test: { name: 'unit', include: ['src/**/*.spec.ts'] } },
      {
        extends: true,
        test: { name: 'int', include: ['test/int/**/*.spec.ts', 'test/query-count/**/*.spec.ts'] },
      },
      {
        extends: true,
        // These floods and outages measure timing and shared state, so files take turns.
        test: {
          name: 'adversarial',
          include: ['test/adversarial/**/*.spec.ts'],
          fileParallelism: false,
          sequence: { groupOrder: 1 },
        },
      },
    ],
  },
});
