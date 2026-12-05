import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { beforeEach, describe, expect, it } from 'vitest';
import { openDb, type Db } from '../../server/db/client';
import { countCreatedSince } from '../../server/utils/items';
import { insertWithUniqueKey } from '../../server/utils/keys';
import { upsertUser } from '../../server/utils/users';
import { migrationsDir, tempDbPath } from '../helpers/env';

let db: Db;
const now = new Date('2026-12-02T12:00:00Z');
const DAY_MS = 24 * 60 * 60 * 1000;
const since = new Date(now.getTime() - DAY_MS);

beforeEach(() => {
  db = openDb(tempDbPath());
  migrate(db, { migrationsFolder: migrationsDir });
  upsertUser(db, { provider: 'google', providerUserId: 'alice' }); // id 1
  upsertUser(db, { provider: 'google', providerUserId: 'bob' }); // id 2
});

function create(userId: number, ageMs: number, kind: 'link' | 'paste' = 'link') {
  insertWithUniqueKey(db, { kind, createdBy: userId, createdAt: new Date(now.getTime() - ageMs) });
}

describe('countCreatedSince', () => {
  it('counts the user’s items of any kind created after `since`', () => {
    create(1, 0);
    create(1, 60_000, 'paste');
    create(1, DAY_MS - 1);
    create(1, DAY_MS); // exactly at `since`: excluded
    create(1, DAY_MS + 60_000);
    create(2, 0); // someone else's

    expect(countCreatedSince(db, 1, since)).toBe(3);
    expect(countCreatedSince(db, 2, since)).toBe(1);
  });

  it('returns 0 for a user with no items', () => {
    expect(countCreatedSince(db, 1, since)).toBe(0);
  });
});
