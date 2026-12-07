// Chunked file uploads, with resume after a network error. Protocol: docs/specs/files.md (Upload protocol).

import type { ApiErrorBody } from '../../shared/utils/error-codes';

/**
 * A failed upload, shaped like `$fetch`'s errors so the forms read both the same way: `data` is the
 * error's JSON body, whose `data.code` FileForm translates (useErrorMessage()). Its `message`
 * ("Upload failed (500)", or the server's English) is for the console only, so this module stays
 * free of i18n and runs in unit tests as it is.
 */
export class UploadError extends Error {
  /** The HTTP status, or undefined when no response came (network error). */
  statusCode?: number;
  /** The parsed JSON error body, when there is one: `message`, and `data: { code, params }` (#106). */
  data?: ApiErrorBody;
  /** The server's `Upload-Offset`, when it sent one (409: where to continue from). */
  offset?: number;

  constructor(statusCode?: number, data?: ApiErrorBody, offset?: number) {
    super(data?.message ?? (statusCode ? `Upload failed (${statusCode})` : 'Upload failed'));
    this.name = 'UploadError';
    this.statusCode = statusCode;
    this.data = data;
    this.offset = offset;
  }
}

/** Waits before each retry after a network error or a 5xx. One more failure in a row gives up. */
export const RETRY_DELAYS_MS = [1000, 2000, 4000, 8000, 16000];

export interface ChunkedUploadOptions {
  /** 0 to 1: bytes the server acknowledged, plus the current chunk's progress. */
  onProgress?: (fraction: number) => void;
  /** True while waiting to retry after an error, false once the server answers again. */
  onRetrying?: (retrying: boolean) => void;
  signal?: AbortSignal;
}

const cancelled = () => new DOMException('Upload cancelled', 'AbortError');

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function parseOffset(header: string | null): number | undefined {
  if (header === null || !/^\d+$/.test(header)) return undefined;
  return Number(header);
}

/** Worth retrying: no response, a server error, or another request still holding the upload (409 without an offset). */
function isRetryable(error: UploadError): boolean {
  const status = error.statusCode;
  return status === undefined || status >= 500 || (status === 409 && error.offset === undefined);
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(cancelled());
    const onAbort = () => {
      clearTimeout(timer);
      reject(cancelled());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

type ChunkResult = { done: true; body: unknown } | { done: false; offset: number };

/**
 * Sends one chunk with `PATCH` and `Upload-Offset`, with upload progress (`$fetch` has none).
 * The browser sets `Content-Length`. Rejects with an `UploadError`, or with an `AbortError`
 * DOMException once `signal` aborts.
 */
function sendChunk(
  url: string,
  chunk: Blob,
  offset: number,
  onProgress: (loaded: number) => void,
  signal?: AbortSignal,
): Promise<ChunkResult> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(cancelled());

    const xhr = new XMLHttpRequest();
    const onAbort = () => xhr.abort();
    signal?.addEventListener('abort', onAbort, { once: true });
    const done = () => signal?.removeEventListener('abort', onAbort);

    xhr.upload.onprogress = (event) => onProgress(Math.min(event.loaded, chunk.size));
    xhr.onload = () => {
      done();
      const nextOffset = parseOffset(xhr.getResponseHeader('Upload-Offset'));
      if (xhr.status === 200) resolve({ done: true, body: parseJson(xhr.responseText) });
      else if (xhr.status === 204 && nextOffset !== undefined) resolve({ done: false, offset: nextOffset });
      else {
        const body = parseJson(xhr.responseText) as ApiErrorBody | undefined;
        reject(new UploadError(xhr.status, body, xhr.status === 409 ? nextOffset : undefined));
      }
    };
    xhr.onerror = () => {
      done();
      reject(new UploadError());
    };
    xhr.onabort = () => {
      done();
      reject(cancelled());
    };

    xhr.open('PATCH', url);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.setRequestHeader('Upload-Offset', String(offset));
    xhr.send(chunk);
  });
}

/** Asks the server how many bytes it has (`HEAD`, `Upload-Offset`). */
async function fetchOffset(url: string, signal?: AbortSignal): Promise<number> {
  let res: Response;
  try {
    res = await fetch(url, { method: 'HEAD', cache: 'no-store', signal });
  } catch (error) {
    if (signal?.aborted) throw cancelled();
    throw new UploadError(undefined, { message: (error as Error).message });
  }
  const offset = parseOffset(res.headers.get('Upload-Offset'));
  if (!res.ok || offset === undefined) throw new UploadError(res.status);
  return offset;
}

/**
 * Sends a pending file's bytes (`key`, from `POST /api/files`) in chunks of `chunkSize`, one after another.
 *
 * - After a network error, a 5xx or a 409 "already uploading", it waits `RETRY_DELAYS_MS`
 *   (the count restarts after each acknowledged chunk), asks `HEAD` for the offset and continues.
 *   One failure more than there are delays rejects.
 * - After a 409 with an offset, it continues from that offset.
 *
 * Resolves with the finished item's JSON (the last chunk's 200). Rejects with an `UploadError`,
 * or with an `AbortError` DOMException once `signal` aborts. Doesn't survive a page reload.
 */
export async function uploadInChunks<T>(
  file: File,
  key: string,
  chunkSize: number,
  { onProgress, onRetrying, signal }: ChunkedUploadOptions = {},
): Promise<T> {
  const url = `/api/files/${encodeURIComponent(key)}/content`;
  const report = (bytes: number) => onProgress?.(file.size > 0 ? Math.min(bytes / file.size, 1) : 1);
  let offset = 0;
  let failures = 0;
  let resync = false;

  for (;;) {
    try {
      if (resync) {
        offset = await fetchOffset(url, signal);
        resync = false;
        onRetrying?.(false);
        report(offset);
      }

      // An empty chunk at the end still finishes a file whose bytes all arrived before a failure.
      const start = offset;
      const chunk = file.slice(start, Math.min(start + chunkSize, file.size));
      const result = await sendChunk(url, chunk, start, (loaded) => report(start + loaded), signal);
      if (result.done) return result.body as T;

      offset = result.offset;
      failures = 0;
      report(offset);
    } catch (error) {
      if (!(error instanceof UploadError)) throw error;
      if (error.statusCode === 409 && error.offset !== undefined) {
        offset = error.offset;
        report(offset);
        continue;
      }
      if (!isRetryable(error) || failures >= RETRY_DELAYS_MS.length) throw error;

      onRetrying?.(true);
      await delay(RETRY_DELAYS_MS[failures++]!, signal);
      resync = true;
    }
  }
}
