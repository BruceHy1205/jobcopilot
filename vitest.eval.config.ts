import { defineConfig } from 'vitest/config';

/**
 * Live model evaluations. Not part of `pnpm test`.
 *
 * Requires EVAL_API_KEY / EVAL_BASE_URL. Without them every test is skipped so
 * a missing key cannot fail CI. Run: `pnpm eval`.
 */
export default defineConfig({
  test: {
    include: ['evals/**/*.eval.ts'],
    environment: 'node',
    testTimeout: 120_000,
  },
});
