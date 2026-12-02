import { resolve } from 'node:path';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';

// Applies pending migrations at startup. The folder comes from runtimeConfig
// (NUXT_MIGRATIONS_DIR), because the Docker image keeps it outside the source tree.
export default defineNitroPlugin(() => {
  migrate(useDb(), { migrationsFolder: resolve(useRuntimeConfig().migrationsDir) });
});
