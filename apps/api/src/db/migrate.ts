/** Applies pending migrations from ./drizzle. Run with `pnpm db:migrate`. */
import { migrate } from 'drizzle-orm/node-postgres/migrator';

import { createDatabase } from '@trackfill/db';
import { assertLocalDatabase } from './local-only.ts';

const databaseUrl = process.env['DATABASE_URL'];
if (databaseUrl === undefined || databaseUrl === '') {
  throw new Error('DATABASE_URL is not set. Copy .env.example to .env.');
}
assertLocalDatabase(databaseUrl, process.env['ALLOW_REMOTE_DATABASE'] === 'true');

const handle = createDatabase(databaseUrl);
try {
  await migrate(handle.db, {
    migrationsFolder: new URL('../../drizzle', import.meta.url).pathname,
  });
  process.stdout.write('Migrations applied.\n');
} finally {
  await handle.close();
}
