import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { beforeEach, describe, expect, it } from 'vitest';
import { items } from '../../server/db/schema';
import { openDb, type Db } from '../../server/db/client';
import { tombstone } from '../../server/utils/items';
import { insertWithUniqueKey } from '../../server/utils/keys';
import { upsertUser } from '../../server/utils/users';
import { migrationsDir, tempDbPath } from '../helpers/env';

const link = {
  kind: 'link' as const,
  targetUrl: 'https://example.com/',
  // The first user of a fresh database (see beforeEach).
  createdBy: 1,
  expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
};

/**
 * A key generator that returns the given keys in order, then `A` repeated to the
 * requested length. Records the lengths asked for.
 */
function sequence(...keys: string[]) {
  const lengths: number[] = [];
  const generate = (length: number) => {
    lengths.push(length);
    return keys.shift() ?? 'A'.repeat(length);
  };
  return { generate, lengths };
}

let db: Db;

beforeEach(() => {
  db = openDb(tempDbPath());
  migrate(db, { migrationsFolder: migrationsDir });
  // items.created_by references users.id.
  upsertUser(db, { provider: 'google', providerUserId: 'alice' });
});

describe('database', () => {
  it('applies the migrations on a fresh file', () => {
    const tables = db.$client.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'items'").all();

    expect(tables).toHaveLength(1);
  });

  it('runs in WAL mode with foreign keys on', () => {
    expect(db.$client.pragma('journal_mode', { simple: true })).toBe('wal');
    expect(db.$client.pragma('foreign_keys', { simple: true })).toBe(1);
  });

  it('rejects an unknown kind', () => {
    expect(() =>
      db.$client.prepare("INSERT INTO items (key, kind, created_at) VALUES ('abcdefg', 'x', 0)").run(),
    ).toThrow(/CHECK constraint failed/);
  });
});

describe('insertWithUniqueKey', () => {
  it('stores the item under a generated key', () => {
    const item = insertWithUniqueKey(db, link);

    expect(item.key).toMatch(/^[0-9A-Za-z]{7}$/);
    expect(item).toMatchObject(link);
    expect(item.createdAt).toBeInstanceOf(Date);
  });

  it('retries with a new key on a conflict', () => {
    insertWithUniqueKey(db, link, () => 'AAAAAAA');
    const { generate, lengths } = sequence('AAAAAAA', 'BBBBBBB');

    const item = insertWithUniqueKey(db, link, generate);

    expect(item.key).toBe('BBBBBBB');
    expect(lengths).toEqual([7, 7]);
  });

  it('switches to 8 chars after 3 conflicts', () => {
    insertWithUniqueKey(db, link, () => 'AAAAAAA');
    const { generate, lengths } = sequence('AAAAAAA', 'AAAAAAA', 'AAAAAAA', 'BBBBBBBB');

    const item = insertWithUniqueKey(db, link, generate);

    expect(item.key).toBe('BBBBBBBB');
    expect(lengths).toEqual([7, 7, 7, 8]);
  });

  it('gives up after 3 more conflicts with 8 chars', () => {
    insertWithUniqueKey(db, link, () => 'AAAAAAA');
    insertWithUniqueKey(db, link, () => 'AAAAAAAA');
    const { generate, lengths } = sequence();

    expect(() => insertWithUniqueKey(db, link, generate)).toThrow(/No free key/);
    expect(lengths).toEqual([7, 7, 7, 8, 8, 8]);
  });

  it('does not retry other errors', () => {
    const { generate, lengths } = sequence();

    expect(() => insertWithUniqueKey(db, { ...link, kind: 'nope' as 'link' }, generate)).toThrow(/CHECK/);
    expect(lengths).toEqual([7]);
  });
});

describe('tombstone', () => {
  it('wipes the payload and keeps the row and key', () => {
    const { key, id } = insertWithUniqueKey(db, {
      ...link,
      kind: 'paste',
      targetUrl: null,
      content: 'secret',
      passwordHash: '$scrypt$fake-hash',
    });
    const now = new Date('2026-12-09T00:00:00Z');

    expect(tombstone(db, key, now)).toBe(true);

    const row = db.select().from(items).where(eq(items.key, key)).get();
    expect(row).toMatchObject({
      id,
      key,
      kind: 'paste',
      targetUrl: null,
      content: null,
      passwordHash: null,
      createdBy: null,
    });
    expect(row?.purgedAt).toEqual(now);
    expect(row?.expiresAt).toEqual(link.expiresAt);
  });

  it('keeps the key taken', () => {
    const { key } = insertWithUniqueKey(db, link);
    tombstone(db, key);
    const { generate, lengths } = sequence(key);

    const item = insertWithUniqueKey(db, link, generate);

    expect(item.key).not.toBe(key);
    expect(lengths).toEqual([7, 7]);
  });

  it('does nothing for an unknown or already purged key', () => {
    const { key } = insertWithUniqueKey(db, link);
    const first = new Date('2026-12-09T00:00:00Z');
    tombstone(db, key, first);

    expect(tombstone(db, key)).toBe(false);
    expect(tombstone(db, 'unknown')).toBe(false);
    expect(db.select().from(items).where(eq(items.key, key)).get()?.purgedAt).toEqual(first);
  });
});
