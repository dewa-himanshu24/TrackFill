import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Unit tests only; integration tests (Docker) run with vitest.integration.config.ts.
    include: ['src/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/main.ts'],
    },
  },
});
