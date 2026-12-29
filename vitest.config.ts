import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Model-calling evaluations live in evals/ and are opt-in via `pnpm eval`,
    // so the default run stays free and offline.
    include: ['packages/*/src/**/*.test.ts', 'apps/*/src/**/*.test.ts', 'evals/**/*.test.ts'],
    environment: 'node',
  },
});
