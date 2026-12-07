import type { H3Event } from 'h3';
import type { UnlockedItem } from '#shared/types/items';
import type { Item } from '../db/schema';

/**
 * A protected item's payload, once the visitor may see it: after `POST /api/items/:key/unlock` checked
 * the password, or for its owner (`GET /api/items/:key`). A file gets a signed content URL that works for
 * `CONTENT_URL_TTL_SECONDS`, never past the item's expiry: its bytes come from the user-content host,
 * another site, where no cookie of the app reaches. The caller checks that the item is live.
 * Null when the payload is missing, which a live item never is: the caller treats it as gone.
 */
export function unlockedPayload(event: H3Event, item: Item, now = new Date()): UnlockedItem | null {
  if (item.kind === 'link' && item.targetUrl !== null) return { kind: 'link', targetUrl: item.targetUrl };
  if (item.kind === 'paste' && item.content !== null) return { kind: 'paste', content: item.content };
  if (item.kind === 'file' && item.fileName !== null && item.fileSize !== null && item.mimeType !== null) {
    // Seconds, rounded down: never past the item's expiry.
    const nowSeconds = Math.floor(now.getTime() / 1000);
    const exp = Math.min(
      nowSeconds + CONTENT_URL_TTL_SECONDS,
      item.expiresAt ? Math.floor(item.expiresAt.getTime() / 1000) : Infinity,
    );
    const contentUrl = signContentUrl(useRuntimeConfig(event).public.contentUrl, item.key, exp, contentSigningKey());
    const video = videoInfoFor(item, contentUrl);
    return {
      kind: 'file',
      name: item.fileName,
      size: item.fileSize,
      mimeType: item.mimeType,
      contentUrl,
      contentUrlExpiresAt: new Date(exp * 1000).toISOString(),
      ...(video ? { video } : {}),
    };
  }
  return null;
}
