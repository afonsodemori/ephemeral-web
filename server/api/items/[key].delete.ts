// Owner delete. Rules: docs/specs/mvp.md (Item lifecycle).
// Someone else's item gets 404, not 403, so keys can't be probed.
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const key = getRouterParam(event, 'key') ?? '';
  const db = useDb();

  const kind = itemKind(db, key);
  if (!deleteOwnItem(db, key, user.id)) {
    throw createError({ statusCode: 404, statusMessage: 'Item not found' });
  }

  // The row is tombstoned first: if the unlink fails, the hourly sweep deletes the file.
  if (kind === 'file') await removeUpload(key);

  setResponseStatus(event, 204);
  return null;
});
