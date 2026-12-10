import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // Blank key so tests never use a real one. dotenv does not overwrite a variable that
    // already exists, so the app sees no key even when api/.env has one.
    env: { JOB_TRACKER_GEMINI_API_KEY: '' },
    // Connecting to the cloud database takes a few seconds.
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
