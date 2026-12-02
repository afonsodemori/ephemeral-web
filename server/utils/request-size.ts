import type { H3Event } from 'h3';

/**
 * Cap for JSON request bodies. Larger than any field limit on purpose: JSON
 * escaping can inflate text up to 6× (`\u0000`), so exact limits are checked by
 * zod on the decoded value, and this cap only stops huge bodies early.
 */
export const MAX_JSON_BODY_BYTES = 1024 * 1024;

/**
 * Rejects a body before it is read: 413 if `Content-Length` exceeds `maxBytes`,
 * 411 if there is no `Content-Length` (chunked), since h3's `readBody` would
 * otherwise buffer an unbounded stream. Node's parser never reads past a declared
 * length, so the header is a reliable bound.
 */
export function assertBodySize(event: H3Event, maxBytes: number): void {
  const header = getRequestHeader(event, 'content-length');

  if (header === undefined) {
    throw createError({ status: 411, message: 'Content-Length required.' });
  }

  const length = Number(header);
  if (!Number.isSafeInteger(length) || length < 0) {
    throw createError({ status: 400, message: 'Invalid Content-Length.' });
  }
  if (length > maxBytes) {
    throw createError({ status: 413, message: 'Request body too large.' });
  }
}
