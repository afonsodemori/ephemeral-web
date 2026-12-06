import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { beforeEach, describe, expect, it } from 'vitest';
import { items, reports, type NewItem, type User } from '../../server/db/schema';
import { openDb, type Db } from '../../server/db/client';
import {
  deleteReportsBefore,
  findReportedItem,
  insertReport,
  markNotified,
  REPORT_PREVIEW_CHARS,
} from '../../server/utils/reports';
import { upsertUser } from '../../server/utils/users';
import { migrationsDir, tempDbPath } from '../helpers/env';

let db: Db;
let alice: User;
const now = new Date('2026-12-03T12:00:00Z');
const DAY_MS = 24 * 60 * 60 * 1000;
const at = (offsetMs: number) => new Date(now.getTime() + offsetMs);

beforeEach(() => {
  db = openDb(tempDbPath());
  migrate(db, { migrationsFolder: migrationsDir });
  alice = upsertUser(db, { provider: 'google', providerUserId: 'alice' }); // id 1
});

function insertItem(key: string, fields: Partial<NewItem> = {}) {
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

const report = { itemKey: 'abc1234', reason: 'spam' as const, details: 'Spam.' };

describe('insertReport and markNotified', () => {
  it('stores a report without notification, then marks it notified', () => {
    const row = insertReport(db, { ...report, reporterEmail: 'me@example.com' }, now);

    expect(row).toMatchObject({ ...report, reporterEmail: 'me@example.com', createdAt: now, notifiedAt: null });

    markNotified(db, row.id, at(1000));
    expect(db.select().from(reports).get()!.notifiedAt).toEqual(at(1000));
  });

  it('stores a missing email as null', () => {
    expect(insertReport(db, report, now).reporterEmail).toBeNull();
  });
});

describe('findReportedItem', () => {
  it('returns null for an unknown key', () => {
    expect(findReportedItem(db, 'nope123', now)).toBeNull();
  });

  it('returns a link with its creator', () => {
    insertItem('Link001');

    expect(findReportedItem(db, 'Link001', now)).toEqual({
      kind: 'link',
      status: 'live',
      targetUrl: 'https://example.com/',
      preview: null,
      file: null,
      creatorPublicId: alice.publicId,
    });
  });

  it('returns a file with its name, type and size', () => {
    insertItem('File001', {
      kind: 'file',
      targetUrl: null,
      fileName: 'cat.png',
      fileSize: 1234,
      mimeType: 'image/png',
      uploadedAt: at(-1000),
    });

    expect(findReportedItem(db, 'File001', now)).toMatchObject({
      kind: 'file',
      status: 'live',
      preview: null,
      file: { name: 'cat.png', mimeType: 'image/png', size: 1234 },
    });
  });

  it('reports a file still uploading as pending', () => {
    insertItem('File002', { kind: 'file', targetUrl: null, fileName: 'cat.png', fileSize: 1234 });

    expect(findReportedItem(db, 'File002', now)!.status).toBe('pending');
  });

  it('truncates a long paste', () => {
    insertItem('Paste01', { kind: 'paste', targetUrl: null, content: 'x'.repeat(REPORT_PREVIEW_CHARS + 10) });

    expect(findReportedItem(db, 'Paste01', now)!.preview).toBe(`${'x'.repeat(REPORT_PREVIEW_CHARS)}…`);
  });

  it.each([
    ['expired', { expiresAt: at(-1000) }],
    ['disabled', { disabledAt: at(-1000) }],
    ['deleted', { deletedAt: at(-1000), purgedAt: at(-1000), targetUrl: null, createdBy: null }],
    ['purged', { expiresAt: at(-DAY_MS), purgedAt: at(-1000), targetUrl: null, createdBy: null }],
  ])('reports the status %s', (status, fields) => {
    insertItem('Item001', fields);

    expect(findReportedItem(db, 'Item001', now)!.status).toBe(status);
  });

  it('has no creator once purged', () => {
    insertItem('Gone001', { purgedAt: at(-1000), targetUrl: null, createdBy: null });

    expect(findReportedItem(db, 'Gone001', now)).toMatchObject({ creatorPublicId: null });
  });
});

describe('deleteReportsBefore', () => {
  it('deletes only reports created before the cutoff', () => {
    insertReport(db, report, at(-91 * DAY_MS));
    insertReport(db, report, at(-89 * DAY_MS));

    expect(deleteReportsBefore(db, at(-90 * DAY_MS))).toBe(1);
    expect(
      db
        .select()
        .from(reports)
        .all()
        .map((r) => r.createdAt),
    ).toEqual([at(-89 * DAY_MS)]);
  });
});
