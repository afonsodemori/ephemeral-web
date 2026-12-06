// Chunked uploads: the checks a PATCH must pass before its body is read.
// Spec: docs/specs/files.md (Upload protocol). Pure, kept free of Nitro auto-imports so unit tests can import it.

/**
 * A byte count from a header (`Content-Length`, `Upload-Offset`): digits only,
 * a safe integer. Undefined when the header is missing, null when it's malformed.
 */
export function parseByteCount(header: string | undefined): number | null | undefined {
  if (header === undefined) return undefined;
  if (!/^\d{1,16}$/.test(header)) return null;
  const value = Number(header);
  return Number.isSafeInteger(value) ? value : null;
}

export interface ChunkRequest {
  /** The client's `Upload-Offset`. */
  offset: number;
  /** The body's `Content-Length`. */
  length: number;
  /** Bytes already received: the partial file's size. */
  current: number;
  /** The file's declared size. */
  declared: number;
  /** The most bytes one request may carry (`runtimeConfig.uploadChunkBytes`). */
  chunkSize: number;
}

export type ChunkRefusal = {
  status: 400 | 409 | 413;
  message: string;
  /** Set on 409: the offset to continue from, sent back in `Upload-Offset`. */
  offset?: number;
};

/**
 * Why a chunk must be refused, or null if it may be appended. Checked in this order:
 * larger than a chunk (413), not at the current offset (409, with the real offset),
 * past the declared size (400). A refused chunk changes nothing.
 */
export function checkChunk({ offset, length, current, declared, chunkSize }: ChunkRequest): ChunkRefusal | null {
  if (length > chunkSize) {
    return { status: 413, message: 'The chunk is too large.' };
  }
  if (offset !== current) {
    return { status: 409, message: "The offset doesn't match the bytes received.", offset: current };
  }
  if (offset + length > declared) {
    return { status: 400, message: 'The chunk goes past the declared size.' };
  }
  return null;
}
