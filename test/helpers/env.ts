import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hostEnv } from './hosts';

export const migrationsDir = fileURLToPath(new URL('../../server/db/migrations', import.meta.url));

/** A path for a fresh SQLite database in a new temporary folder. */
export function tempDbPath(): string {
  return join(mkdtempSync(join(tmpdir(), 'ephemeral-test-')), 'db.sqlite');
}

/**
 * Environment for an e2e test server: the test hosts, an app secret, a fresh
 * temporary database and uploads folder (tests never touch `.data/`) and no email API key.
 */
export function testEnv() {
  const databasePath = tempDbPath();

  return {
    ...hostEnv,
    NUXT_DATABASE_PATH: databasePath,
    NUXT_MIGRATIONS_DIR: migrationsDir,
    NUXT_UPLOADS_DIR: join(dirname(databasePath), 'uploads'),
    // No disk reserve, so uploads don't depend on the machine's free space.
    // test/e2e/files.test.ts sets a huge one to check the 507.
    NUXT_UPLOADS_MIN_FREE_BYTES: '0',
    // Small chunks (64 KiB instead of 10 MiB), so test/e2e/files.test.ts sends files in several.
    NUXT_UPLOAD_CHUNK_BYTES: String(64 * 1024),
    // Builds never generate an app secret; the session cookie is sealed with it.
    NUXT_APP_SECRET: 'test-app-secret-at-least-32-characters-long',
    // A developer's .env may hold a real email API key: tests never send email to Resend.
    // test/e2e/reports-email.test.ts sets its own key and a local mock URL.
    NUXT_EMAIL_API_KEY: '',
    NUXT_EMAIL_API_URL: 'http://127.0.0.1:9/emails',
  };
}
