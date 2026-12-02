import { resolve } from 'node:path';
import { openDb, type Db } from '../db/client';

let db: Db | undefined;

/** The app's database, opened once at `runtimeConfig.databasePath` (WAL, foreign keys on). */
export function useDb(): Db {
  db ??= openDb(resolve(useRuntimeConfig().databasePath));
  return db;
}
