import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Unit tests only; integration tests (Docker) run with vitest.integration.config.ts.
    include: ['src/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      // PROMPT.md §6: the 80% line threshold applies to API services.
      include: ['src/services/**/*.ts'],
      exclude: ['src/**/*.test.ts'],
      thresholds: { lines: 80 },
    },
  },
});
