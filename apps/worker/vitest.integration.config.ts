import { defineConfig } from 'vitest/config';

/** The worker against real Postgres, Redis and BullMQ, started by Testcontainers (needs Docker). */
export default defineConfig({
  test: {
    include: ['test/integration/**/*.test.ts'],
    globalSetup: ['test/integration/global-setup.ts'],
    testTimeout: 30_000,
    hookTimeout: 180_000,
    fileParallelism: false,
  },
});
