import { defineConfig } from 'vitest/config';

/** Integration tests against real Postgres and Redis started by Testcontainers (needs Docker). */
export default defineConfig({
  test: {
    include: ['test/integration/**/*.test.ts'],
    globalSetup: ['test/integration/global-setup.ts'],
    testTimeout: 30_000,
    hookTimeout: 180_000,
    // Files share one database; each test signs in fresh users so they never see each other's data.
    fileParallelism: false,
  },
});
