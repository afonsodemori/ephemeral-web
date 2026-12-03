import { and, count, desc, eq, gt, isNull, lte, or, sql } from 'drizzle-orm';
import { items, type Item } from '../db/schema';
import type { Db } from '../db/client';

/** Longest an item may live: 7 days. Enforced in app code, not in the schema. */
export const MAX_TTL_MS = 7 * 24 * 60 * 60 * 1000;

type Lifecycle = Pick<Item, 'expiresAt' | 'disabledAt' | 'deletedAt' | 'purgedAt'>;

/**
 * Whether an item may be served. Check it on every read.
 * A null `expiresAt` means a persistent item (admin-only, later).
 */
export function isLive(item: Lifecycle, now = new Date()): boolean {
  if (item.disabledAt || item.deletedAt || item.purgedAt) return false;
  return item.expiresAt === null || item.expiresAt > now;
}

/**
 * Wipes an item's payload and creator and sets `purgedAt`. The row and its key
 * stay, so the key is never handed out again and the short host can answer 410.
 * Returns false if the key doesn't exist or was already purged.
 */
export function tombstone(db: Db, key: string, now = new Date()): boolean {
  const result = db
    .update(items)
    .set({ targetUrl: null, content: null, createdBy: null, purgedAt: now })
    .where(and(eq(items.key, key), isNull(items.purgedAt)))
    .run();

  return result.changes > 0;
}

/**
 * Tombstones every expired item that isn't purged yet, in one `UPDATE`, like
 * `tombstone()` does for one key. Disabled items are included: they keep their
 * payload (evidence for abuse review) only until they expire. Items without an
 * `expiresAt` (persistent, later) never match. Returns how many were purged.
 */
export function purgeExpired(db: Db, now = new Date()): number {
  const result = db
    .update(items)
    .set({ targetUrl: null, content: null, createdBy: null, purgedAt: now })
    .where(and(lte(items.expiresAt, now), isNull(items.purgedAt)))
    .run();

  return result.changes;
}

/** Items (any kind) the user created strictly after `since`. Used by the create quota. */
export function countCreatedSince(db: Db, githubId: number, since: Date): number {
  const row = db
    .select({ n: count() })
    .from(items)
    .where(and(eq(items.createdBy, githubId), gt(items.createdAt, since)))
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
    or(isNull(items.expiresAt), gt(items.expiresAt, now)),
  );
}

export interface ListedItem {
  key: string;
  kind: Item['kind'];
  targetUrl: string | null;
  /** First `PREVIEW_CHARS` characters of a paste, plus `…` if longer. Null for other kinds. */
  preview: string | null;
  createdAt: Date;
  expiresAt: Date | null;
}

/**
 * The user's live items, newest first, at most `limit`. Loads only the start of
 * each paste (SQLite's `substr` counts characters, so it never splits one).
 */
export function listLiveItems(db: Db, githubId: number, now = new Date(), limit = LIST_LIMIT): ListedItem[] {
  const rows = db
    .select({
      key: items.key,
      kind: items.kind,
      targetUrl: items.targetUrl,
      head: sql<string | null>`substr(${items.content}, 1, ${PREVIEW_CHARS + 1})`,
      createdAt: items.createdAt,
      expiresAt: items.expiresAt,
      disabledAt: items.disabledAt,
      deletedAt: items.deletedAt,
      purgedAt: items.purgedAt,
    })
    .from(items)
    .where(and(eq(items.createdBy, githubId), liveCondition(now)))
    .orderBy(desc(items.createdAt), desc(items.id))
    .limit(limit)
    .all();

  return rows
    .filter((row) => isLive(row, now))
    .map(({ key, kind, targetUrl, head, createdAt, expiresAt }) => ({
      key,
      kind,
      targetUrl,
      preview:
        kind === 'paste' && head !== null
          ? head.length > PREVIEW_CHARS
            ? `${head.slice(0, PREVIEW_CHARS)}…`
            : head
          : null,
      createdAt,
      expiresAt,
    }));
}

/**
 * Owner delete: sets `deletedAt` and tombstones the item at once (payload and
 * creator wiped, `purgedAt` set). Only a live item of this user can be deleted.
 * Returns false otherwise (unknown key, someone else's item, not live).
 */
export function deleteOwnItem(db: Db, key: string, githubId: number, now = new Date()): boolean {
  const result = db
    .update(items)
    .set({ targetUrl: null, content: null, createdBy: null, deletedAt: now, purgedAt: now })
    .where(and(eq(items.key, key), eq(items.createdBy, githubId), liveCondition(now)))
    .run();

  return result.changes > 0;
}
