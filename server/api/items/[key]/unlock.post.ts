import { eq } from 'drizzle-orm';
import { unlockSchema } from '#shared/schemas/password';
import type { UnlockedItem } from '#shared/types/items';
import { items } from '../../../db/schema';

// Unlocks a password-protected link, paste or file. Rules: docs/specs/mvp.md (Limits),
// docs/specs/files.md (Password-protected files). A file unlocks into a short-lived signed content URL:
// its bytes come from the user-content host, another site, where no cookie of the app reaches.

/** A password is at most 128 characters; JSON escaping can inflate it up to 6×. */
const MAX_BODY_BYTES = 4 * 1024;

// In memory: IPs are never stored. Every attempt counts, right ones included.
// No per-key cap across IPs: it would let anyone lock every visitor out of a key.
const perKeyLimiter = createRateLimiter({ limit: 10, windowMs: 15 * 60 * 1000 });
const perIpLimiter = createRateLimiter({ limit: 60, windowMs: 60 * 60 * 1000 });

export default defineEventHandler(async (event): Promise<UnlockedItem> => {
  setResponseHeaders(event, { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' });

  const key = getRouterParam(event, 'key') ?? '';
  const ip = clientIp(event);
  // Both limiters always count, so hammering one key also uses up the per-IP budget.
  const underKeyLimit = perKeyLimiter.hit(`${ip} ${key}`);
  const underIpLimit = perIpLimiter.hit(ip);
  if (!underKeyLimit || !underIpLimit) {
    throw createError({ status: 429, message: 'Too many attempts. Try again later.' });
  }

  assertBodySize(event, MAX_BODY_BYTES);
  const { password } = await readValidatedBody(event, unlockSchema.parse);

  const item = useDb().select().from(items).where(eq(items.key, key)).get();
  if (!item || item.passwordHash === null) {
    throw createError({ statusCode: 404, statusMessage: 'Not found' });
  }
  if (!isLive(item)) {
    throw createError({ statusCode: 410, statusMessage: 'Expired or removed' });
  }

  if (!(await verifyPassword(item.passwordHash, password))) {
    throw createError({ status: 403, message: 'Wrong password.' });
  }

  // A live item always has its payload; treat a missing one as gone rather than crash.
  if (item.kind === 'link' && item.targetUrl !== null) return { kind: 'link', targetUrl: item.targetUrl };
  if (item.kind === 'paste' && item.content !== null) return { kind: 'paste', content: item.content };
  if (item.kind === 'file' && item.fileName !== null && item.fileSize !== null && item.mimeType !== null) {
    // Seconds, rounded down: never past the item's expiry.
    const nowSeconds = Math.floor(Date.now() / 1000);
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
  throw createError({ statusCode: 410, statusMessage: 'Expired or removed' });
});
