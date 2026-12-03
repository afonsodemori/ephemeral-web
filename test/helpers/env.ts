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
 * Environment for an e2e test server: the test hosts, an app secret, a fresh
 * temporary database (tests never touch `.data/db.sqlite`) and no email API key.
 */
export function testEnv() {
  return {
    ...hostEnv,
    NUXT_DATABASE_PATH: tempDbPath(),
    NUXT_MIGRATIONS_DIR: migrationsDir,
    // Builds never generate an app secret; the session cookie is sealed with it.
    NUXT_APP_SECRET: 'test-app-secret-at-least-32-characters-long',
    // A developer's .env may hold a real email API key: tests never send email to Resend.
    // test/e2e/reports-email.test.ts sets its own key and a local mock URL.
    NUXT_EMAIL_API_KEY: '',
    NUXT_EMAIL_API_URL: 'http://127.0.0.1:9/emails',
  };
}
