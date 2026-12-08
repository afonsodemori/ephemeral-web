import { eq } from 'drizzle-orm';
import type { ViewItem } from '#shared/types/items';
import { classForMime } from '#shared/utils/files';
import { items } from '../../db/schema';

// Public read for the view page `/view/:key`. Rules: docs/specs/items.md (Pages), docs/specs/files.md (Viewing).
// Unknown key → 404; not live → 410. An unprotected link has nothing to show here, so it's a 404 too,
// except for its owner, who sees its target.
// A protected item returns no content or target: those come from POST /api/items/:key/unlock.
// Nor, for a file, its name, size or type: a name can say as much as the content.
// Its owner is never asked for the password (#100): they get the unlocked payload here, as the
// dashboard already shows them the target, the start of the text or the file name.
// An unprotected paste returns its text, and its content URL (#102): Preview, Raw and Download.
// An unprotected file returns its metadata: its bytes come only from the user-content host.
// A text file adds the start of its text (#102), shown escaped like a paste.
// A video adds its versions (#77): the transcoded MP4 and the poster, once the worker wrote them.
export default defineEventHandler(async (event): Promise<ViewItem> => {
  setResponseHeaders(event, { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' });

  const key = getRouterParam(event, 'key') ?? '';
  const item = useDb().select().from(items).where(eq(items.key, key)).get();
  const isProtected = item?.passwordHash != null;
  // The session is only read when the item exists: an unknown key costs no user lookup.
  const user = item ? await currentUser(event) : null;
  const owned = user !== null && item?.createdBy === user.id;

  if (!item || (item.kind === 'link' && !isProtected && !owned)) {
    throw createError({ statusCode: 404, statusMessage: 'Not found' });
  }

  if (!isLive(item)) {
    throw createError({ statusCode: 410, statusMessage: 'Expired or removed' });
  }

  const meta = {
    key: item.key,
    createdAt: item.createdAt.toISOString(),
    expiresAt: item.expiresAt?.toISOString() ?? null,
    owned,
  };

  if (isProtected) {
    if (!owned) return { ...meta, kind: item.kind, protected: true };
    // A live item always has its payload; treat a missing one as gone rather than crash.
    const unlocked = await unlockedPayload(event, item);
    if (!unlocked) throw createError({ statusCode: 410, statusMessage: 'Expired or removed' });
    return { ...meta, kind: item.kind, protected: true, unlocked };
  }

  if (item.kind === 'link') {
    // Only the owner gets here (see above). A live link always has its target.
    if (item.targetUrl === null) throw createError({ statusCode: 410, statusMessage: 'Expired or removed' });
    return { ...meta, kind: 'link', protected: false, targetUrl: item.targetUrl };
  }

  if (item.kind === 'file') {
    // A live file always has its metadata; treat a missing one as gone rather than crash.
    if (item.fileName === null || item.fileSize === null || item.mimeType === null) {
      throw createError({ statusCode: 410, statusMessage: 'Expired or removed' });
    }
    const contentUrl = contentUrlFor(useRuntimeConfig(event).public, item.key);
    const video = videoInfoFor(item, contentUrl);
    const textPreview = classForMime(item.mimeType) === 'text' ? await readTextPreview(uploadPath(item.key)) : null;
    return {
      ...meta,
      kind: 'file',
      protected: false,
      name: item.fileName,
      size: item.fileSize,
      mimeType: item.mimeType,
      contentUrl,
      ...(video ? { video } : {}),
      ...(textPreview ? { textPreview } : {}),
    };
  }

  // A live paste always has content; treat a missing one as gone rather than crash.
  if (item.content === null) {
    throw createError({ statusCode: 410, statusMessage: 'Expired or removed' });
  }

  return {
    ...meta,
    kind: 'paste',
    protected: false,
    content: item.content,
    markdown: item.markdown ?? false,
    contentUrl: contentUrlFor(useRuntimeConfig(event).public, item.key),
  };
});
