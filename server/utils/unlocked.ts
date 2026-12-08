import type { H3Event } from 'h3';
import type { UnlockedItem } from '#shared/types/items';
import { classForMime } from '#shared/utils/files';
import { CONTENT_URL_TTL_SECONDS } from '#shared/utils/item-urls';
import type { Item } from '../db/schema';

/**
 * A content URL for a protected paste or file: signed, working for `CONTENT_URL_TTL_SECONDS`, never past
 * the item's expiry. The bytes come from the user-content host, another site, where no cookie of the app
 * reaches.
 */
function signedContentUrl(event: H3Event, item: Item, now: Date): { contentUrl: string; contentUrlExpiresAt: string } {
  // Seconds, rounded down: never past the item's expiry.
  const nowSeconds = Math.floor(now.getTime() / 1000);
  const exp = Math.min(
    nowSeconds + CONTENT_URL_TTL_SECONDS,
    item.expiresAt ? Math.floor(item.expiresAt.getTime() / 1000) : Infinity,
  );
  return {
    contentUrl: signContentUrl(useRuntimeConfig(event).public.contentUrl, item.key, exp, contentSigningKey()),
    contentUrlExpiresAt: new Date(exp * 1000).toISOString(),
  };
}

/**
 * A protected item's payload, once the visitor may see it: after `POST /api/items/:key/unlock` checked
 * the password, or for its owner (`GET /api/items/:key`). A paste (#102) or a file gets a signed content
 * URL (signedContentUrl()); a text file also gets the start of its text. The caller checks that the item
 * is live. Null when the payload is missing, which a live item never is: the caller treats it as gone.
 */
export async function unlockedPayload(event: H3Event, item: Item, now = new Date()): Promise<UnlockedItem | null> {
  if (item.kind === 'link' && item.targetUrl !== null) return { kind: 'link', targetUrl: item.targetUrl };
  if (item.kind === 'paste' && item.content !== null) {
    return {
      kind: 'paste',
      content: item.content,
      markdown: item.markdown ?? false,
      ...signedContentUrl(event, item, now),
    };
  }
  if (item.kind === 'file' && item.fileName !== null && item.fileSize !== null && item.mimeType !== null) {
    const signed = signedContentUrl(event, item, now);
    const video = videoInfoFor(item, signed.contentUrl);
    const textPreview = classForMime(item.mimeType) === 'text' ? await readTextPreview(uploadPath(item.key)) : null;
    return {
      kind: 'file',
      name: item.fileName,
      size: item.fileSize,
      mimeType: item.mimeType,
      ...signed,
      ...(video ? { video } : {}),
      ...(textPreview ? { textPreview } : {}),
    };
  }
  return null;
}
