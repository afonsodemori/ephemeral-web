import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { beforeEach, describe, expect, it } from 'vitest';
import { items, type NewItem } from '../../server/db/schema';
import { openDb, type Db } from '../../server/db/client';
import { deleteOwnItem, listLiveItems, purgeExpired } from '../../server/utils/items';
import { insertWithKey } from '../../server/utils/keys';
import { upsertUser } from '../../server/utils/users';
import { migrationsDir, tempDbPath } from '../helpers/env';

let db: Db;
const now = new Date('2026-12-02T12:00:00Z');
const DAY_MS = 24 * 60 * 60 * 1000;
const at = (offsetMs: number) => new Date(now.getTime() + offsetMs);

beforeEach(() => {
  db = openDb(tempDbPath());
  migrate(db, { migrationsFolder: migrationsDir });
  upsertUser(db, { provider: 'google', providerUserId: 'alice' }); // id 1
  upsertUser(db, { provider: 'google', providerUserId: 'bob' }); // id 2
});

function insert(key: string, fields: Partial<NewItem> = {}) {
  db.insert(items)
    .values({
      key,
      kind: 'link',
      targetUrl: 'https://example.com/',
      createdBy: 1,
      createdAt: at(-60_000),
      expiresAt: at(DAY_MS),
      ...fields,
    })
    .run();
}

const row = (key: string) => db.select().from(items).where(eq(items.key, key)).get()!;

describe('listLiveItems', () => {
  it('lists only the user’s live items, newest first', () => {
    insert('Old0001', { createdAt: at(-3 * 60_000) });
    insert('New0001', { createdAt: at(-60_000) });
    insert('Mid0001', { createdAt: at(-2 * 60_000), kind: 'paste', targetUrl: null, content: 'hi' });
    insert('Bob0001', { createdBy: 2 });
    insert('Exp0001', { expiresAt: now }); // expires exactly now: not live
    insert('Dis0001', { disabledAt: at(-1) });
    insert('Del0001', { deletedAt: at(-1) });
    insert('Pur0001', { purgedAt: at(-1) });

    const list = listLiveItems(db, 1, now);

    expect(list.map((i) => i.key)).toEqual(['New0001', 'Mid0001', 'Old0001']);
    expect(list[0]).toEqual({
      key: 'New0001',
      kind: 'link',
      targetUrl: 'https://example.com/',
      preview: null,
      protected: false,
      createdAt: at(-60_000),
      expiresAt: at(DAY_MS),
    });
  });

  it('includes persistent items (no expiry)', () => {
    insert('Pers001', { expiresAt: null });

    expect(listLiveItems(db, 1, now).map((i) => i.key)).toEqual(['Pers001']);
  });

  it('caps the list at `limit`, dropping the oldest', () => {
    for (let i = 0; i < 5; i++) insert(`Lim000${i}`, { createdAt: at(-i * 1000) });

    expect(listLiveItems(db, 1, now, 3).map((i) => i.key)).toEqual(['Lim0000', 'Lim0001', 'Lim0002']);
  });

  it.each([
    ['short text as is', 'hello\nworld', 'hello\nworld'],
    ['exactly 100 characters as is', 'a'.repeat(100), 'a'.repeat(100)],
    ['longer text cut at 100 characters', 'a'.repeat(101), `${'a'.repeat(100)}…`],
    ['multi-byte text cut by characters', '€'.repeat(150), `${'€'.repeat(100)}…`],
  ])('previews %s', (_, content, preview) => {
    insert('Paste01', { kind: 'paste', targetUrl: null, content });

    expect(listLiveItems(db, 1, now)[0]!.preview).toBe(preview);
  });
});

describe('listLiveItems: password protection', () => {
  it('flags protected items and never returns the hash', () => {
    insert('Prot001', { passwordHash: '$scrypt$fake-hash' });
    insert('Open001', { createdAt: at(-2 * 60_000) });

    const list = listLiveItems(db, 1, now);

    expect(list.map((i) => [i.key, i.protected])).toEqual([
      ['Prot001', true],
      ['Open001', false],
    ]);
    expect(JSON.stringify(list)).not.toContain('scrypt');
  });
});

describe('deleteOwnItem', () => {
  it('sets deletedAt and tombstones the owner’s live item', () => {
    insert('Mine001', { kind: 'paste', targetUrl: null, content: 'secret', passwordHash: '$scrypt$fake-hash' });

    expect(deleteOwnItem(db, 'Mine001', 1, now)).toBe(true);
    expect(row('Mine001')).toMatchObject({
      targetUrl: null,
      content: null,
      passwordHash: null,
      createdBy: null,
      deletedAt: now,
      purgedAt: now,
    });
    expect(listLiveItems(db, 1, now)).toEqual([]);
  });

  it('refuses someone else’s item and leaves it untouched', () => {
    insert('Bob0001', { createdBy: 2 });

    expect(deleteOwnItem(db, 'Bob0001', 1, now)).toBe(false);
    expect(row('Bob0001')).toMatchObject({ createdBy: 2, targetUrl: 'https://example.com/', deletedAt: null });
  });

  it.each<[string, Partial<NewItem>]>([
    ['expired', { expiresAt: at(-1) }],
    ['disabled', { disabledAt: at(-1) }],
    ['deleted', { deletedAt: at(-1) }],
  ])('refuses an %s item', (_, fields) => {
    insert('Gone001', fields);

    expect(deleteOwnItem(db, 'Gone001', 1, now)).toBe(false);
    expect(row('Gone001').targetUrl).toBe('https://example.com/');
  });

  it('refuses an unknown key and a second delete', () => {
    insert('Once001');

    expect(deleteOwnItem(db, 'Nope001', 1, now)).toBe(false);
    expect(deleteOwnItem(db, 'Once001', 1, now)).toBe(true);
    expect(deleteOwnItem(db, 'Once001', 1, now)).toBe(false);
  });
});

describe('purgeExpired', () => {
  it('tombstones expired items, disabled ones included, and leaves the rest alone', () => {
    const earlier = at(-2 * DAY_MS);
    insert('ExpLink', { expiresAt: at(-1) });
    insert('ExpPast', {
      kind: 'paste',
      targetUrl: null,
      content: 'secret',
      passwordHash: '$scrypt$fake-hash',
      expiresAt: at(-DAY_MS),
    });
    insert('ExpNow1', { expiresAt: now }); // expires exactly now
    insert('DisExp1', { disabledAt: at(-2 * 60_000), expiresAt: at(-1) });
    insert('Live001');
    insert('DisLive', { disabledAt: at(-1) });
    insert('Purged1', { targetUrl: null, createdBy: null, expiresAt: at(-DAY_MS), purgedAt: earlier });
    insert('Forever', { expiresAt: null });
    const before = db.select().from(items).all();

    expect(purgeExpired(db, now)).toBe(4);

    for (const key of ['ExpLink', 'ExpPast', 'ExpNow1', 'DisExp1']) {
      const old = before.find((r) => r.key === key)!;
      expect(row(key)).toEqual({
        ...old,
        targetUrl: null,
        content: null,
        passwordHash: null,
        createdBy: null,
        purgedAt: now,
      });
    }
    for (const key of ['Live001', 'DisLive', 'Purged1', 'Forever']) {
      expect(row(key)).toEqual(before.find((r) => r.key === key));
    }
    expect(db.select().from(items).all()).toHaveLength(before.length);

    expect(purgeExpired(db, now)).toBe(0);
  });
});

describe('insertWithKey', () => {
  const values = { kind: 'link' as const, targetUrl: 'https://example.com/', createdBy: 2, createdAt: now };

  it('inserts under the given key', () => {
    expect(insertWithKey(db, values, 'my-talk')).toMatchObject({ key: 'my-talk', createdBy: 2 });
    expect(row('my-talk').targetUrl).toBe('https://example.com/');
  });

  it('returns null for a live key', () => {
    insert('taken01');
    expect(insertWithKey(db, values, 'taken01')).toBeNull();
    expect(row('taken01').createdBy).toBe(1);
  });

  it('returns null for a tombstoned key', () => {
    insert('purged1', { targetUrl: null, createdBy: null, purgedAt: at(-1000) });
    expect(insertWithKey(db, values, 'purged1')).toBeNull();
  });

  it('is case-sensitive', () => {
    insert('MyTalk');
    expect(insertWithKey(db, values, 'mytalk')).toMatchObject({ key: 'mytalk' });
  });
});
