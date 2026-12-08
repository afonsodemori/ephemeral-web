import { sql } from 'drizzle-orm';
import { check, index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { REPORT_REASONS } from '../../shared/schemas/report';

// Data model: docs/specs/items.md (Data model, Item lifecycle), accounts.md and abuse.md (Data model).

export const ITEM_KINDS = ['link', 'paste', 'file'] as const;

// A video's background transcoding job (#77, docs/specs/files.md, Transcoding).
export const TRANSCODE_STATUSES = ['queued', 'running', 'done', 'failed'] as const;
export type TranscodeStatus = (typeof TRANSCODE_STATUSES)[number];

const timestamp = (name: string) => integer(name, { mode: 'timestamp_ms' });

// Sign-in providers. Checked in code only, so adding one needs no table rebuild.
export const AUTH_PROVIDERS = ['google'] as const;
export type AuthProvider = (typeof AUTH_PROVIDERS)[number];

// One row per account that ever signed in. Upserted on login, never deleted.
// No name, email or avatar: the avatar URL lives only in the session cookie.
export const users = sqliteTable(
  'users',
  {
    // Internal: foreign keys only. Never leaves the server (use publicId).
    id: integer('id').primaryKey({ autoIncrement: true }),
    // Random base62, set at the first sign-in and never changed. Shown to the user, used by the operator.
    publicId: text('public_id').notNull().unique(),
    provider: text('provider', { enum: AUTH_PROVIDERS }).notNull(),
    // The provider's stable account ID (Google's `sub`), never an email. Text: Google's is up to 255 chars.
    providerUserId: text('provider_user_id').notNull(),
    createdAt: timestamp('created_at')
      .notNull()
      .$defaultFn(() => new Date()),
    lastLoginAt: timestamp('last_login_at')
      .notNull()
      .$defaultFn(() => new Date()),
    // Set by the operator with SQL. Checked at login and by requireUser().
    bannedAt: timestamp('banned_at'),
  },
  (t) => [uniqueIndex('users_provider_user_idx').on(t.provider, t.providerUserId)],
);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;

export const items = sqliteTable(
  'items',
  {
    id: integer('id').primaryKey(),
    key: text('key').notNull().unique(),
    kind: text('kind', { enum: ITEM_KINDS }).notNull(),
    // Payload: wiped when the item is purged (tombstoned).
    targetUrl: text('target_url'),
    content: text('content'),
    // Pastes only (#102): the creator marked the text as Markdown, so the content host renders it.
    // Not payload: kept on purge, like `keep_metadata`.
    markdown: integer('markdown', { mode: 'boolean' }),
    // scrypt hash (nuxt-auth-utils `hashPassword`) when password-protected, else null.
    // Never the password itself, never returned or logged.
    passwordHash: text('password_hash'),
    // Files (docs/specs/files.md). The bytes live on disk as `<uploadsDir>/<key>`.
    // Sanitized original name (sanitizeFileName()), never in URLs or logs. Payload.
    fileName: text('file_name'),
    // Bytes: declared on create, the real size once uploaded. Not payload: kept on purge.
    fileSize: integer('file_size'),
    // Detected from the file's leading bytes, null until the upload is finished. Payload.
    mimeType: text('mime_type'),
    // The uploader kept the file's metadata in the Privacy check (#96). Null or false: it was
    // stripped at finish (images losslessly, video and audio by an ffmpeg remux).
    keepMetadata: integer('keep_metadata', { mode: 'boolean' }),
    // Null while the bytes are still arriving: a file without it isn't live.
    uploadedAt: timestamp('uploaded_at'),
    // Videos (#77). The original stays live and untouched; a job writes `<key>.transcoded.mp4`
    // and `<key>.poster.jpg` next to it. Null for anything but a video with a video stream.
    transcodeStatus: text('transcode_status', { enum: TRANSCODE_STATUSES }),
    // Whether every browser plays the original (H.264 MP4, VP8/VP9/AV1 WebM), from ffprobe at finish.
    originalPlayable: integer('original_playable', { mode: 'boolean' }),
    // An MP4 or WebM original's RFC 6381 codecs (`hvc1.1.6.L120.B0,mp4a.40.2`), from ffprobe at finish:
    // the view page asks the visitor's browser whether it plays them. Null when unknown.
    originalCodecs: text('original_codecs'),
    // Whether the job writes a transcoded MP4. False for an MP4 every browser already plays, with its
    // index first and within 1080p: a copy would only duplicate it. Null (older rows) counts as true.
    needsTranscode: integer('needs_transcode', { mode: 'boolean' }),
    // Bytes of the transcoded MP4, once done. Not payload: kept on purge, like `fileSize`.
    transcodedSize: integer('transcoded_size'),
    // When the transcoded MP4 and the poster were written: their `Last-Modified`.
    transcodedAt: timestamp('transcoded_at'),
    posterAt: timestamp('poster_at'),
    createdBy: integer('created_by').references(() => users.id),
    createdAt: timestamp('created_at')
      .notNull()
      .$defaultFn(() => new Date()),
    // Nullable so admin-only persistent items can come later. The MVP always sets it.
    expiresAt: timestamp('expires_at'),
    disabledAt: timestamp('disabled_at'),
    deletedAt: timestamp('deleted_at'),
    purgedAt: timestamp('purged_at'),
  },
  (t) => [
    index('items_expires_at_idx').on(t.expiresAt),
    index('items_created_by_idx').on(t.createdBy),
    index('items_transcode_status_idx').on(t.transcodeStatus),
    check('items_kind_check', sql`${t.kind} IN ('link', 'paste', 'file')`),
  ],
);

export type Item = typeof items.$inferSelect;
export type NewItem = typeof items.$inferInsert;

// Abuse reports from /report. No IP addresses. Deleted after `legal.reportRetentionDays`
// by the `reports:purge` task.
export const reports = sqliteTable(
  'reports',
  {
    id: integer('id').primaryKey(),
    // Free text, not a foreign key: reports for unknown keys (typos) are kept too.
    itemKey: text('item_key').notNull(),
    reason: text('reason', { enum: REPORT_REASONS }).notNull(),
    details: text('details').notNull(),
    reporterEmail: text('reporter_email'),
    createdAt: timestamp('created_at')
      .notNull()
      .$defaultFn(() => new Date()),
    // Set once the email provider accepted the notification.
    notifiedAt: timestamp('notified_at'),
  },
  (t) => [
    index('reports_created_at_idx').on(t.createdAt),
    check('reports_reason_check', sql`${t.reason} IN ('phishing', 'malware', 'spam', 'illegal', 'copyright', 'other')`),
  ],
);

export type Report = typeof reports.$inferSelect;
export type NewReport = typeof reports.$inferInsert;
