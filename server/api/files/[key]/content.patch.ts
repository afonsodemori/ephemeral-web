// Step 2 of an upload: one chunk of the file's bytes, as the raw request body, at `Upload-Offset`.
// Rules: docs/specs/files.md (Upload protocol). Only the creator's pending file is found:
// anything else answers 404, so keys can't be probed.
// A refused or interrupted chunk keeps the upload pending; a failure while finishing it tombstones the item.

export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const config = useRuntimeConfig(event);
  const key = getRouterParam(event, 'key') ?? '';

  const item = ownPendingUpload(useDb(), key, user.id);
  if (!item) throw createError({ statusCode: 404, statusMessage: 'Not found' });

  if (!lockUpload(key)) {
    throw createError({ status: 409, message: 'This file is already being uploaded.' });
  }

  try {
    const length = parseByteCount(getRequestHeader(event, 'content-length'));
    if (length === undefined) throw createError({ status: 411, message: 'Content-Length required.' });
    if (length === null) throw createError({ status: 400, message: 'Invalid Content-Length.' });
    const offset = parseByteCount(getRequestHeader(event, 'upload-offset'));
    if (offset === undefined || offset === null) {
      throw createError({ status: 400, message: 'A valid Upload-Offset is required.' });
    }

    const refusal = checkChunk({
      offset,
      length,
      current: await currentOffset(key),
      declared: item.fileSize ?? 0,
      chunkSize: Number(config.uploadChunkBytes),
    });
    if (refusal) {
      if (refusal.offset !== undefined) setResponseHeader(event, 'Upload-Offset', refusal.offset);
      throw createError({ status: refusal.status, message: refusal.message });
    }

    const chunk = await appendChunk(event, item, offset, length);
    setResponseHeader(event, 'Upload-Offset', chunk.offset);
    if (!chunk.finished) {
      setResponseStatus(event, 204);
      return null;
    }

    const file = chunk.finished;
    // A video is live already; its transcoded version comes from the worker (#77).
    if (file.transcodeStatus === 'queued') wakeVideoWorker();
    // A protected file's content URL answers 403 without a signature: the form doesn't show it.
    return {
      key: file.key,
      shortUrl: shortUrlFor(config.public, file.key),
      viewUrl: viewUrlFor(config.public, file.key),
      contentUrl: contentUrlFor(config.public, file.key),
      name: file.fileName,
      size: file.fileSize,
      mimeType: file.mimeType,
      expiresAt: file.expiresAt?.toISOString() ?? null,
      protected: file.passwordHash !== null,
      transcoding: file.transcodeStatus === 'queued' && file.needsTranscode === true,
    };
  } finally {
    unlockUpload(key);
  }
});
