import { eq } from 'drizzle-orm';
import type { ViewItem } from '#shared/types/items';
import { items } from '../../db/schema';

// Public read for the view page `/view/:key`. Rules: docs/specs/mvp.md (Pages).
// Unknown key, an unprotected link (nothing to show here) or a file → 404; not live → 410.
// A protected item returns no content or target: those come from POST /api/items/:key/unlock.
export default defineEventHandler((event): ViewItem => {
  setResponseHeaders(event, { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' });

  const key = getRouterParam(event, 'key') ?? '';
  const item = useDb().select().from(items).where(eq(items.key, key)).get();
  const isProtected = item?.passwordHash != null;

  if (!item || item.kind === 'file' || (item.kind === 'link' && !isProtected)) {
    throw createError({ statusCode: 404, statusMessage: 'Not found' });
  }

  if (!isLive(item)) {
    throw createError({ statusCode: 410, statusMessage: 'Expired or removed' });
  }

  const meta = {
    key: item.key,
    createdAt: item.createdAt.toISOString(),
    expiresAt: item.expiresAt?.toISOString() ?? null,
  };

  if (isProtected) return { ...meta, kind: item.kind, protected: true };

  // A live paste always has content; treat a missing one as gone rather than crash.
  if (item.content === null) {
    throw createError({ statusCode: 410, statusMessage: 'Expired or removed' });
  }

  return { ...meta, kind: 'paste', protected: false, content: item.content };
});
