// Where an upload stands, to resume it: `Upload-Offset` (bytes received) and `Upload-Length`
// (the declared size). Rules: docs/specs/files.md (Upload protocol). Owner only, pending files only: else 404.
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const key = getRouterParam(event, 'key') ?? '';

  const item = ownPendingUpload(useDb(), key, user.id);
  if (!item) throw createError({ statusCode: 404, statusMessage: 'Not found' });

  setResponseHeaders(event, {
    'Upload-Offset': await currentOffset(key),
    'Upload-Length': item.fileSize ?? 0,
    'Cache-Control': 'no-store',
  });
  setResponseStatus(event, 204);
  return null;
});
