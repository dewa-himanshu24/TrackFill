import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Parsers take a Document; jsdom provides DOMParser for tests.
    environment: 'jsdom',
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/index.ts', 'src/testing/**'],
      thresholds: { lines: 80 },
    },
  },
});
