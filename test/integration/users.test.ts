import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { beforeEach, describe, expect, it } from 'vitest';
import { items, users } from '../../server/db/schema';
import { openDb, type Db } from '../../server/db/client';
import { upsertUser } from '../../server/utils/users';
import { migrationsDir, tempDbPath } from '../helpers/env';

let db: Db;

beforeEach(() => {
  db = openDb(tempDbPath());
  migrate(db, { migrationsFolder: migrationsDir });
});

describe('upsertUser', () => {
  const first = new Date('2026-12-01T00:00:00Z');
  const second = new Date('2026-12-02T00:00:00Z');

  it('creates the user on first login', () => {
    const user = upsertUser(db, { githubId: 1, login: 'alice', avatarUrl: 'https://a.test/1' }, first);

    expect(user).toEqual({
      githubId: 1,
      login: 'alice',
      avatarUrl: 'https://a.test/1',
      createdAt: first,
      lastLoginAt: first,
      bannedAt: null,
    });
  });

  it('refreshes the profile and last login, and keeps createdAt', () => {
    upsertUser(db, { githubId: 1, login: 'alice', avatarUrl: null }, first);

    const user = upsertUser(db, { githubId: 1, login: 'alice-renamed', avatarUrl: 'https://a.test/2' }, second);

    expect(user).toMatchObject({
      login: 'alice-renamed',
      avatarUrl: 'https://a.test/2',
      createdAt: first,
      lastLoginAt: second,
    });
    expect(db.select().from(users).all()).toHaveLength(1);
  });

  it('keeps a ban', () => {
    upsertUser(db, { githubId: 1, login: 'alice', avatarUrl: null }, first);
    db.update(users).set({ bannedAt: first }).where(eq(users.githubId, 1)).run();

    expect(upsertUser(db, { githubId: 1, login: 'alice', avatarUrl: null }, second).bannedAt).toEqual(first);
  });
});

describe('items.created_by', () => {
  it('must reference an existing user', () => {
    const item = { key: 'abcdefg', kind: 'link' as const, targetUrl: 'https://example.com/', createdBy: 7 };

    expect(() => db.insert(items).values(item).run()).toThrow(/FOREIGN KEY constraint failed/);

    upsertUser(db, { githubId: 7, login: 'bob', avatarUrl: null });
    expect(() => db.insert(items).values(item).run()).not.toThrow();
  });
});
