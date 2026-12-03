import { eq } from 'drizzle-orm';
import { items } from '../../db/schema';

// Public read of a paste, for the view page. Unknown key or a non-paste → 404,
// a paste that isn't live → 410.
export default defineEventHandler((event) => {
  setResponseHeaders(event, { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' });

  const key = getRouterParam(event, 'key') ?? '';
  const item = useDb().select().from(items).where(eq(items.key, key)).get();

  if (!item || item.kind !== 'paste') {
    throw createError({ statusCode: 404, statusMessage: 'Paste not found' });
  }

  // A live paste always has content; treat a missing one as gone rather than crash.
  if (!isLive(item) || item.content === null) {
    throw createError({ statusCode: 410, statusMessage: 'Paste expired or removed' });
  }

  return {
    key: item.key,
    content: item.content,
    createdAt: item.createdAt.toISOString(),
    expiresAt: item.expiresAt?.toISOString() ?? null,
  };
});
