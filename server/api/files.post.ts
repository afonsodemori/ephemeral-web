import { fileSchema } from '#shared/schemas/file';

// Step 1 of an upload: checks the metadata and reserves the key with a pending item.
// The bytes follow in chunks with PATCH /api/files/:key/content. Rules: docs/specs/files.md (Upload protocol).

/** The metadata is small: a name of at most 255 characters, JSON-escaped up to 6×. */
const MAX_BODY_BYTES = 16 * 1024;

export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  if (!isAdmin(user)) {
    throw createError({ status: 403, message: 'File uploads are limited to admins for now.' });
  }

  assertBodySize(event, MAX_BODY_BYTES);
  const { name, size, customKey, password, keepMetadata, ...expiry } = await readValidatedBody(event, fileSchema.parse);
  // Hashed and checked before the quota: nothing may await between the quota check and the insert.
  const passwordHash = password ? await hashPassword(password) : null;
  // Stripping a video or audio file's metadata writes a second copy before replacing the first.
  await assertDiskSpace(keepMetadata ? size : 2 * size);

  // No await from here on: the quota check and the insert run in one tick.
  const now = new Date();
  const expiresAt = expiresAtFor(expiry, user, now);
  if (customKey !== undefined) assertCustomKeyAllowed(customKey, user);
  enforceCreateQuota(user, now);

  const item = insertItem(
    useDb(),
    {
      kind: 'file',
      fileName: sanitizeFileName(name),
      fileSize: size,
      passwordHash,
      keepMetadata: keepMetadata === true,
      createdBy: user.id,
      createdAt: now,
      expiresAt,
    },
    customKey,
  );

  // The client sends chunks of at most this many bytes: it never hardcodes the size.
  return { key: item.key, chunkSize: Number(useRuntimeConfig(event).uploadChunkBytes) };
});
