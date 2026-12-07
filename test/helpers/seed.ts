import Database from 'better-sqlite3';

export const DAY_MS = 24 * 60 * 60 * 1000;

export interface Seed {
  key: string;
  kind?: 'link' | 'paste' | 'file';
  targetUrl?: string | null;
  content?: string | null;
  /** Pastes (#102): rendered as Markdown on the content host. */
  markdown?: boolean;
  fileName?: string | null;
  fileSize?: number | null;
  mimeType?: string | null;
  /** Null for a pending file. */
  uploadedAt?: number | null;
  /** Videos (#77): their job, and whether every browser plays the original. */
  transcodeStatus?: 'queued' | 'running' | 'done' | 'failed' | null;
  originalPlayable?: boolean;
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
 * A `file` gets no target URL and is uploaded now unless told otherwise.
 */
export function seed(dbPath: string, item: Seed) {
  const now = Date.now();
  const kind = item.kind ?? 'link';
  const sqlite = new Database(dbPath);
  try {
    sqlite
      .prepare(
        `INSERT INTO items (key, kind, target_url, content, markdown, file_name, file_size, mime_type, uploaded_at,
                            transcode_status, original_playable,
                            created_by, created_at, expires_at, disabled_at, deleted_at, purged_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        item.key,
        kind,
        item.targetUrl === undefined ? (kind === 'file' ? null : 'https://example.com/target?q=1') : item.targetUrl,
        item.content ?? null,
        item.markdown === undefined ? null : Number(item.markdown),
        item.fileName ?? null,
        item.fileSize ?? null,
        item.mimeType ?? null,
        item.uploadedAt === undefined ? (kind === 'file' ? now : null) : item.uploadedAt,
        item.transcodeStatus ?? null,
        item.originalPlayable === undefined ? null : Number(item.originalPlayable),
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
