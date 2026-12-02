import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hostEnv } from './hosts';

export const migrationsDir = fileURLToPath(new URL('../../server/db/migrations', import.meta.url));

/** A path for a fresh SQLite database in a new temporary folder. */
export function tempDbPath(): string {
  return join(mkdtempSync(join(tmpdir(), 'ephemeral-test-')), 'db.sqlite');
}

/**
 * Environment for an e2e test server: the test hosts, an app secret and a fresh
 * temporary database, so tests never touch `.data/db.sqlite`.
 */
export function testEnv() {
  return {
    ...hostEnv,
    NUXT_DATABASE_PATH: tempDbPath(),
    NUXT_MIGRATIONS_DIR: migrationsDir,
    // Builds never generate an app secret; the session cookie is sealed with it.
    NUXT_APP_SECRET: 'test-app-secret-at-least-32-characters-long',
  };
}
