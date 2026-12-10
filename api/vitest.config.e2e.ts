import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // Connecting to the cloud database takes a few seconds.
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
