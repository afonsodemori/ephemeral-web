import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import * as schema from './schema';

export type Db = ReturnType<typeof openDb>;

/**
 * Opens (and creates, with its folder) the SQLite database at `path`.
 * Free of Nitro auto-imports so tests can open a temporary database.
 * The app uses the `useDb()` singleton.
 */
export function openDb(path: string) {
  mkdirSync(dirname(path), { recursive: true });

  const sqlite = new Database(path);
  // WAL lets the infra backup read the file while the app is running.
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');

  return drizzle(sqlite, { schema });
}
