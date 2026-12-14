import { defineConfig } from 'drizzle-kit';

// Used only by `pnpm db:generate`, which compares the schema with the migration history and
// needs no database connection.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  strict: true,
});
