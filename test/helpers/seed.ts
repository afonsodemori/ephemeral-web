import Database from 'better-sqlite3';

export const DAY_MS = 24 * 60 * 60 * 1000;

export interface Seed {
  key: string;
  kind?: 'link' | 'paste';
  targetUrl?: string | null;
  content?: string | null;
  expiresAt?: number | null;
  disabledAt?: number;
  deletedAt?: number;
  purgedAt?: number;
  /** Needs a users row (foreign key): sign the user in first. */
  createdBy?: number;
  createdAt?: number;
}

/**
 * Inserts an item row directly into the test server's database. A link to
 * `https://example.com/target?q=1`, live for 7 days, unless told otherwise.
 */
export function seed(dbPath: string, item: Seed) {
  const now = Date.now();
  const sqlite = new Database(dbPath);
  try {
    sqlite
      .prepare(
        `INSERT INTO items (key, kind, target_url, content, created_by, created_at, expires_at, disabled_at, deleted_at, purged_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        item.key,
        item.kind ?? 'link',
        item.targetUrl === undefined ? 'https://example.com/target?q=1' : item.targetUrl,
        item.content ?? null,
        item.createdBy ?? null,
        item.createdAt ?? now,
        item.expiresAt === undefined ? now + 7 * DAY_MS : item.expiresAt,
        item.disabledAt ?? null,
        item.deletedAt ?? null,
        item.purgedAt ?? null,
      );
  } finally {
    sqlite.close();
  }
}
