import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { beforeEach, describe, expect, it } from 'vitest';
import { items, users } from '../../server/db/schema';
import { openDb, type Db } from '../../server/db/client';
import { PUBLIC_ID_LENGTH, upsertUser } from '../../server/utils/users';
import { migrationsDir, tempDbPath } from '../helpers/env';

let db: Db;

beforeEach(() => {
  db = openDb(tempDbPath());
  migrate(db, { migrationsFolder: migrationsDir });
});

describe('upsertUser', () => {
  const first = new Date('2026-12-01T00:00:00Z');
  const second = new Date('2026-12-02T00:00:00Z');
  // Google account IDs are digit strings longer than Number.MAX_SAFE_INTEGER.
  const sub = '110248495921238986420';

  it('creates the user on first login with a random public ID', () => {
    const user = upsertUser(db, { provider: 'google', providerUserId: sub }, first);

    expect(user).toEqual({
      id: 1,
      publicId: expect.stringMatching(new RegExp(`^[0-9A-Za-z]{${PUBLIC_ID_LENGTH}}$`)),
      provider: 'google',
      providerUserId: sub,
      createdAt: first,
      lastLoginAt: first,
      bannedAt: null,
    });
  });

  it('keeps the ID, public ID and createdAt on a later login, and refreshes lastLoginAt', () => {
    const created = upsertUser(db, { provider: 'google', providerUserId: sub }, first);

    const user = upsertUser(db, { provider: 'google', providerUserId: sub }, second);

    expect(user).toEqual({ ...created, lastLoginAt: second });
    expect(db.select().from(users).all()).toHaveLength(1);
  });

  it('gives each account its own public ID', () => {
    const a = upsertUser(db, { provider: 'google', providerUserId: '1' });
    const b = upsertUser(db, { provider: 'google', providerUserId: '2' });

    expect(a.id).not.toBe(b.id);
    expect(a.publicId).not.toBe(b.publicId);
  });

  it('treats the same ID from another provider as another account', () => {
    upsertUser(db, { provider: 'google', providerUserId: '1' });
    // A second provider isn't configured yet: insert as one would arrive.
    db.$client
      .prepare(
        "INSERT INTO users (public_id, provider, provider_user_id, created_at, last_login_at) VALUES ('other00001', 'other', '1', 0, 0)",
      )
      .run();

    expect(upsertUser(db, { provider: 'google', providerUserId: '1' }).id).toBe(1);
    expect(db.select().from(users).all()).toHaveLength(2);
  });

  it('keeps a ban', () => {
    const { id } = upsertUser(db, { provider: 'google', providerUserId: sub }, first);
    db.update(users).set({ bannedAt: first }).where(eq(users.id, id)).run();

    expect(upsertUser(db, { provider: 'google', providerUserId: sub }, second).bannedAt).toEqual(first);
  });

  it('never reuses the ID of a deleted user', () => {
    const { id } = upsertUser(db, { provider: 'google', providerUserId: '1' });
    db.delete(users).where(eq(users.id, id)).run();

    expect(upsertUser(db, { provider: 'google', providerUserId: '2' }).id).toBe(id + 1);
  });
});

describe('items.created_by', () => {
  it('must reference an existing user', () => {
    const item = { key: 'abcdefg', kind: 'link' as const, targetUrl: 'https://example.com/', createdBy: 1 };

    expect(() => db.insert(items).values(item).run()).toThrow(/FOREIGN KEY constraint failed/);

    upsertUser(db, { provider: 'google', providerUserId: 'bob' });
    expect(() => db.insert(items).values(item).run()).not.toThrow();
  });
});
