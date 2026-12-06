import { eq } from 'drizzle-orm';
import { items } from '../../../db/schema';

// Step 2 of an upload: the file's bytes, as the raw request body. Rules: docs/specs/files.md (Upload protocol).
// Only the creator's pending file is found: anything else answers 404, so keys can't be probed.
// One attempt per key: once the request is accepted, any failure tombstones the item.

/** Keys with a PUT in flight, in memory: a second request for one of them gets 409. */
const inFlight = new Set<string>();

export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const config = useRuntimeConfig(event).public;
  const db = useDb();
  const key = getRouterParam(event, 'key') ?? '';

  const item = db.select().from(items).where(eq(items.key, key)).get();
  const now = new Date();
  if (
    !isPending(item) ||
    item.createdBy !== user.id ||
    item.disabledAt !== null ||
    item.deletedAt !== null ||
    (item.expiresAt !== null && item.expiresAt <= now)
  ) {
    throw createError({ statusCode: 404, statusMessage: 'Not found' });
  }

  if (inFlight.has(key)) {
    throw createError({ status: 409, message: 'This file is already being uploaded.' });
  }
  inFlight.add(key);

  try {
    const header = getRequestHeader(event, 'content-length');
    if (header === undefined) {
      await discardUpload(db, key);
      throw createError({ status: 411, message: 'Content-Length required.' });
    }
    if (Number(header) !== item.fileSize) {
      await discardUpload(db, key);
      throw createError({ status: 400, message: "The file doesn't match its declared size." });
    }

    const file = await receiveUpload(event, item);

    return {
      key: file.key,
      shortUrl: shortUrlFor(config, file.key),
      viewUrl: viewUrlFor(config, file.key),
      contentUrl: contentUrlFor(config, file.key),
      name: file.fileName,
      size: file.fileSize,
      mimeType: file.mimeType,
      expiresAt: file.expiresAt?.toISOString() ?? null,
    };
  } finally {
    inFlight.delete(key);
  }
});
