import { existsSync } from 'node:fs';
import Database from 'better-sqlite3';
import { setup } from '@nuxt/test-utils/e2e';
import { describe, expect, it } from 'vitest';
import { testEnv } from '../helpers/env';

describe('database at startup', async () => {
  const env = testEnv();
  await setup({ env });

  it('creates the database and applies the migrations', () => {
    expect(existsSync(env.NUXT_DATABASE_PATH)).toBe(true);

    const sqlite = new Database(env.NUXT_DATABASE_PATH, { readonly: true });
    try {
      const tables = sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").pluck().all();
      expect(tables).toContain('items');
      expect(tables).toContain('__drizzle_migrations');
    } finally {
      sqlite.close();
    }
  });
});
