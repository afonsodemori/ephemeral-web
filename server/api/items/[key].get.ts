import { eq } from 'drizzle-orm';
import type { ViewItem } from '#shared/types/items';
import { items } from '../../db/schema';

// Public read for the view page `/view/:key`. Rules: docs/specs/mvp.md (Pages), docs/specs/files.md (Viewing).
// Unknown key or an unprotected link (nothing to show here) → 404; not live → 410.
// A protected item returns no content or target: those come from POST /api/items/:key/unlock.
// Nor, for a file, its name, size or type: a name can say as much as the content.
// An unprotected file returns its metadata: its bytes come only from the user-content host.
// A video adds its versions (#77): the transcoded MP4 and the poster, once the worker wrote them.
export default defineEventHandler((event): ViewItem => {
  setResponseHeaders(event, { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' });

  const key = getRouterParam(event, 'key') ?? '';
  const item = useDb().select().from(items).where(eq(items.key, key)).get();
  const isProtected = item?.passwordHash != null;

  if (!item || (item.kind === 'link' && !isProtected)) {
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

  if (item.kind === 'file') {
    // A live file always has its metadata; treat a missing one as gone rather than crash.
    if (item.fileName === null || item.fileSize === null || item.mimeType === null) {
      throw createError({ statusCode: 410, statusMessage: 'Expired or removed' });
    }
    const contentUrl = contentUrlFor(useRuntimeConfig(event).public, item.key);
    const video = videoInfoFor(item, contentUrl);
    return {
      ...meta,
      kind: 'file',
      protected: false,
      name: item.fileName,
      size: item.fileSize,
      mimeType: item.mimeType,
      contentUrl,
      ...(video ? { video } : {}),
    };
  }

  // A live paste always has content; treat a missing one as gone rather than crash.
  if (item.content === null) {
    throw createError({ statusCode: 410, statusMessage: 'Expired or removed' });
  }

  return { ...meta, kind: 'paste', protected: false, content: item.content };
});
