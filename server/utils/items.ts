import { and, asc, count, desc, eq, gt, inArray, isNotNull, isNull, lte, ne, or, sql } from 'drizzle-orm';
import { items, type Item } from '../db/schema';
import type { Db } from '../db/client';

type Lifecycle = Pick<Item, 'kind' | 'uploadedAt' | 'expiresAt' | 'disabledAt' | 'deletedAt' | 'purgedAt'>;

/**
 * Whether an item may be served. Check it on every read.
 * A null `expiresAt` means a persistent item (admin-only, `never` in shared/utils/expiry.ts).
 * A file whose bytes are still arriving (`uploadedAt` null) isn't live.
 */
export function isLive(item: Lifecycle, now = new Date()): boolean {
  if (item.disabledAt || item.deletedAt || item.purgedAt) return false;
  if (item.kind === 'file' && item.uploadedAt === null) return false;
  return item.expiresAt === null || item.expiresAt > now;
}

/**
 * The columns a tombstone wipes: the payload (password hash and file name and type
 * included), the creator, and a video's job state, so a purged item drops out of the queue.
 * `fileSize` and `transcodedSize` aren't payload and stay.
 */
const WIPED = {
  targetUrl: null,
  content: null,
  passwordHash: null,
  fileName: null,
  mimeType: null,
  createdBy: null,
  transcodeStatus: null,
  originalPlayable: null,
  originalCodecs: null,
  needsTranscode: null,
  transcodedAt: null,
  posterAt: null,
} as const;

/**
 * Wipes an item's payload (password hash included) and creator and sets `purgedAt`. The row and its key
 * stay, so the key is never handed out again and the short host can answer 410.
 * Returns false if the key doesn't exist or was already purged.
 */
export function tombstone(db: Db, key: string, now = new Date()): boolean {
  const result = db
    .update(items)
    .set({ ...WIPED, purgedAt: now })
    .where(and(eq(items.key, key), isNull(items.purgedAt)))
    .run();

  return result.changes > 0;
}

/**
 * Tombstones every expired item that isn't purged yet, in one `UPDATE`, like
 * `tombstone()` does for one key. Disabled items are included: they keep their
 * payload (evidence for abuse review) only until they expire. Items without an
 * `expiresAt` (persistent, admin-only) never match. Returns how many were purged,
 * and the keys of the purged files: the caller deletes their bytes (removeUpload()).
 */
export function purgeExpired(db: Db, now = new Date()): { purged: number; fileKeys: string[] } {
  const rows = db
    .update(items)
    .set({ ...WIPED, purgedAt: now })
    .where(and(lte(items.expiresAt, now), isNull(items.purgedAt)))
    .returning({ key: items.key, kind: items.kind })
    .all();

  return { purged: rows.length, fileKeys: rows.filter((row) => row.kind === 'file').map((row) => row.key) };
}

/** How long a pending file may go without a chunk before the hourly task gives up on it. */
export const ABANDONED_UPLOAD_MS = 24 * 60 * 60 * 1000;

/** Whether an upload whose last chunk arrived at `lastActivity` (its creation, before any) is abandoned. */
export function isAbandoned(lastActivity: Date, now = new Date()): boolean {
  return lastActivity.getTime() < now.getTime() - ABANDONED_UPLOAD_MS;
}

/** SQL for a pending file: bytes not finished, not tombstoned. Keep in step with isPending() (server/utils/uploads.ts). */
const pendingCondition = () => and(eq(items.kind, 'file'), isNull(items.uploadedAt), isNull(items.purgedAt));

/** Every pending file's key and creation time. The caller reads their partial files' `mtime`s. */
export function pendingUploads(db: Db): { key: string; createdAt: Date }[] {
  return db.select({ key: items.key, createdAt: items.createdAt }).from(items).where(pendingCondition()).all();
}

/** SQLite allows at most 32766 bound parameters; stay far below it. */
const KEY_BATCH = 500;

/**
 * Tombstones the given pending files: the keys the caller found idle (idleUploadKeys()).
 * Keys that stopped being pending meanwhile are skipped. Returns the keys tombstoned:
 * the caller deletes their partial files (removeUpload()).
 */
export function purgeAbandonedUploads(db: Db, keys: string[], now = new Date()): string[] {
  const purged: string[] = [];
  for (let i = 0; i < keys.length; i += KEY_BATCH) {
    const rows = db
      .update(items)
      .set({ ...WIPED, purgedAt: now })
      .where(and(inArray(items.key, keys.slice(i, i + KEY_BATCH)), pendingCondition()))
      .returning({ key: items.key })
      .all();
    purged.push(...rows.map((row) => row.key));
  }
  return purged;
}

/** Items (any kind) the user created strictly after `since`. Used by the create quota. */
export function countCreatedSince(db: Db, userId: number, since: Date): number {
  const row = db
    .select({ n: count() })
    .from(items)
    .where(and(eq(items.createdBy, userId), gt(items.createdAt, since)))
    .get();

  return row?.n ?? 0;
}

/** Most items the dashboard lists. The quota keeps a user at about 700 live items. */
export const LIST_LIMIT = 1000;
/** Characters of a paste shown in the dashboard list. */
export const PREVIEW_CHARS = 100;

/** SQL form of `isLive()`, to filter in the query. Keep the two in step. */
function liveCondition(now: Date) {
  return and(
    isNull(items.disabledAt),
    isNull(items.deletedAt),
    isNull(items.purgedAt),
    or(ne(items.kind, 'file'), isNotNull(items.uploadedAt)),
    or(isNull(items.expiresAt), gt(items.expiresAt, now)),
  );
}

export interface ListedItem {
  key: string;
  kind: Item['kind'];
  targetUrl: string | null;
  /** First `PREVIEW_CHARS` characters of a paste, plus `…` if longer. Null for other kinds. */
  preview: string | null;
  /** Whether the item has a password. The hash itself never leaves the DB layer. */
  protected: boolean;
  /** Files only, else null. */
  fileName: string | null;
  fileSize: number | null;
  mimeType: string | null;
  /**
   * Videos only, else null: their transcoded copy's job (#77). Null too for a video that gets no
   * copy: its job only writes a poster, nothing the owner waits for.
   */
  transcodeStatus: Item['transcodeStatus'];
  createdAt: Date;
  expiresAt: Date | null;
}

/**
 * The user's live items, newest first, at most `limit`. Loads only the start of
 * each paste (SQLite's `substr` counts characters, so it never splits one).
 */
export function listLiveItems(db: Db, userId: number, now = new Date(), limit = LIST_LIMIT): ListedItem[] {
  const rows = db
    .select({
      key: items.key,
      kind: items.kind,
      targetUrl: items.targetUrl,
      head: sql<string | null>`substr(${items.content}, 1, ${PREVIEW_CHARS + 1})`,
      hasPassword: sql<number>`${items.passwordHash} IS NOT NULL`,
      fileName: items.fileName,
      fileSize: items.fileSize,
      mimeType: items.mimeType,
      transcodeStatus: items.transcodeStatus,
      needsTranscode: items.needsTranscode,
      uploadedAt: items.uploadedAt,
      createdAt: items.createdAt,
      expiresAt: items.expiresAt,
      disabledAt: items.disabledAt,
      deletedAt: items.deletedAt,
      purgedAt: items.purgedAt,
    })
    .from(items)
    .where(and(eq(items.createdBy, userId), liveCondition(now)))
    .orderBy(desc(items.createdAt), desc(items.id))
    .limit(limit)
    .all();

  return rows
    .filter((row) => isLive(row, now))
    .map(
      ({
        key,
        kind,
        targetUrl,
        head,
        hasPassword,
        fileName,
        fileSize,
        mimeType,
        transcodeStatus,
        needsTranscode,
        createdAt,
        expiresAt,
      }) => ({
        key,
        kind,
        targetUrl,
        preview:
          kind === 'paste' && head !== null
            ? head.length > PREVIEW_CHARS
              ? `${head.slice(0, PREVIEW_CHARS)}…`
              : head
            : null,
        protected: hasPassword === 1,
        fileName,
        fileSize,
        mimeType,
        transcodeStatus: needsTranscode === false ? null : transcodeStatus,
        createdAt,
        expiresAt,
      }),
    );
}

/**
 * Owner delete: sets `deletedAt` and tombstones the item at once (payload and
 * creator wiped, `purgedAt` set). Only a live item of this user can be deleted.
 * The caller deletes a file's bytes (removeUpload()).
 * Returns false otherwise (unknown key, someone else's item, not live).
 */
export function deleteOwnItem(db: Db, key: string, userId: number, now = new Date()): boolean {
  const result = db
    .update(items)
    .set({ ...WIPED, deletedAt: now, purgedAt: now })
    .where(and(eq(items.key, key), eq(items.createdBy, userId), liveCondition(now)))
    .run();

  return result.changes > 0;
}

/**
 * Owner cancel of an upload: like deleteOwnItem(), for the user's own pending file
 * (bytes not finished), which isn't live yet. Disabled files are left to their expiry.
 * The caller deletes the partial file (removeUpload()). Returns false otherwise.
 */
export function cancelOwnUpload(db: Db, key: string, userId: number, now = new Date()): boolean {
  const result = db
    .update(items)
    .set({ ...WIPED, deletedAt: now, purgedAt: now })
    .where(and(eq(items.key, key), eq(items.createdBy, userId), isNull(items.disabledAt), pendingCondition()))
    .run();

  return result.changes > 0;
}

/** The kind of the item under `key`, or undefined for an unknown key. */
export function itemKind(db: Db, key: string): Item['kind'] | undefined {
  return db.select({ kind: items.kind }).from(items).where(eq(items.key, key)).get()?.kind;
}

// Video jobs (#77, docs/specs/files.md, Transcoding). One worker runs them one at a time
// (server/utils/video-worker.ts). Every update checks the state it expects, so a job whose item
// was deleted or purged meanwhile changes nothing.

export interface VideoJob {
  key: string;
  mimeType: string;
  /** False: the job only writes a poster (needsTranscodedCopy()). */
  needsTranscode: boolean;
}

/**
 * Takes the oldest queued job of a live video (by upload time) and sets it to `running`.
 * Disabled and expired videos wait: a purge clears their status. Undefined when there's none.
 */
export function takeNextVideoJob(db: Db, now = new Date()): VideoJob | undefined {
  const row = db
    .select({ key: items.key, mimeType: items.mimeType, needsTranscode: items.needsTranscode })
    .from(items)
    .where(and(eq(items.transcodeStatus, 'queued'), eq(items.kind, 'file'), liveCondition(now)))
    .orderBy(asc(items.uploadedAt), asc(items.id))
    .get();
  if (!row?.mimeType) return undefined;

  const taken = db
    .update(items)
    .set({ transcodeStatus: 'running' })
    .where(and(eq(items.key, row.key), eq(items.transcodeStatus, 'queued')))
    .run();
  // Rows from before `needs_transcode` existed always got a copy.
  const job = { key: row.key, mimeType: row.mimeType, needsTranscode: row.needsTranscode !== false };
  return taken.changes > 0 ? job : undefined;
}

/** At startup no job runs: puts every `running` job back in the queue. Returns how many. */
export function requeueRunningJobs(db: Db): number {
  return db.update(items).set({ transcodeStatus: 'queued' }).where(eq(items.transcodeStatus, 'running')).run().changes;
}

/** Puts a running job back in the queue (not enough disk space yet). */
export function returnVideoJob(db: Db, key: string): boolean {
  return (
    db
      .update(items)
      .set({ transcodeStatus: 'queued' })
      .where(and(eq(items.key, key), eq(items.transcodeStatus, 'running')))
      .run().changes > 0
  );
}

const runningJob = (key: string) =>
  and(eq(items.key, key), eq(items.transcodeStatus, 'running'), isNull(items.purgedAt));

/** Records the poster of a running job. False if the job's item was deleted or purged meanwhile. */
export function markPosterReady(db: Db, key: string, now = new Date()): boolean {
  return db.update(items).set({ posterAt: now }).where(runningJob(key)).run().changes > 0;
}

/**
 * Finishes a running job: the transcoded version, `size` bytes, is in place, or `null` for a
 * job that only wrote a poster. False if the job's item was deleted or purged meanwhile: the
 * caller deletes the files it wrote.
 */
export function finishVideoJob(db: Db, key: string, size: number | null, now = new Date()): boolean {
  return (
    db
      .update(items)
      .set({ transcodeStatus: 'done', transcodedSize: size, transcodedAt: size === null ? null : now })
      .where(runningJob(key))
      .run().changes > 0
  );
}

/** Marks a running job failed. The item stays live: its original is still served. */
export function failVideoJob(db: Db, key: string): boolean {
  return db.update(items).set({ transcodeStatus: 'failed' }).where(runningJob(key)).run().changes > 0;
}

/** How many video jobs are waiting, for the worker's log line. */
export function countQueuedVideoJobs(db: Db): number {
  return db.select({ n: count() }).from(items).where(eq(items.transcodeStatus, 'queued')).get()?.n ?? 0;
}
