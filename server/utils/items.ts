import { and, eq, isNull } from 'drizzle-orm';
import { items, type Item } from '../db/schema';
import type { Db } from '../db/client';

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
