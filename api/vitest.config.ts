import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Resolves the path aliases declared in tsconfig.json, including the ones
  // added by `nest g library`. Requires Vite 8, which ships this option.
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.spec.ts'],
    // Blank key so tests never use a real one. dotenv does not overwrite a variable that
    // already exists, so the app sees no key even when api/.env has one.
    env: { JOB_TRACKER_GEMINI_API_KEY: '' },
  },
});
