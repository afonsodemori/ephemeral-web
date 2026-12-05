import { defineConfig } from 'drizzle-kit';

// Migrations are generated with `npm run db:generate` and committed.
// The server applies them at startup (server/plugins/migrations.ts).
export default defineConfig({
  dialect: 'sqlite',
  schema: './server/db/schema.ts',
  out: './server/db/migrations',
});
