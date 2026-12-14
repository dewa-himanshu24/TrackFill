import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { RedisContainer } from '@testcontainers/redis';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { TestProject } from 'vitest/node';

import { createDatabase } from '../../src/db/client.ts';

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string;
    redisUrl: string;
  }
}

/** Same images as compose.yaml, so tests run on the versions developers use. */
export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const [postgres, redis] = await Promise.all([
    new PostgreSqlContainer('postgres:19.0-alpine').start(),
    new RedisContainer('redis:8.12-alpine').start(),
  ]);

  const database = createDatabase(postgres.getConnectionUri());
  try {
    await migrate(database.db, {
      migrationsFolder: new URL('../../drizzle', import.meta.url).pathname,
    });
  } finally {
    await database.close();
  }

  project.provide('databaseUrl', postgres.getConnectionUri());
  project.provide('redisUrl', redis.getConnectionUrl());

  return async () => {
    await Promise.all([postgres.stop(), redis.stop()]);
  };
}
