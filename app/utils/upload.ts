/** A failed upload, shaped like `$fetch`'s errors so the forms read both the same way. */
export class UploadError extends Error {
  /** The HTTP status, or undefined when no response came (network error). */
  statusCode?: number;
  /** The parsed JSON error body, when there is one. */
  data?: { message?: string };

  constructor(statusCode?: number, data?: { message?: string }) {
    super(data?.message ?? (statusCode ? `Upload failed (${statusCode})` : 'Upload failed'));
    this.name = 'UploadError';
    this.statusCode = statusCode;
    this.data = data;
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/**
 * Sends a file as the raw body of a `PUT`, with upload progress (`$fetch` has none).
 * Resolves with the parsed JSON response. Rejects with an `UploadError`, or with an
 * `AbortError` DOMException once `signal` aborts. The browser sets `Content-Length`.
 */
export function putFile<T>(
  url: string,
  file: File,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<T> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Upload cancelled', 'AbortError'));
      return;
    }

    const xhr = new XMLHttpRequest();
    const onAbort = () => xhr.abort();
    signal?.addEventListener('abort', onAbort, { once: true });
    const done = () => signal?.removeEventListener('abort', onAbort);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) onProgress(event.loaded / event.total);
    };
    xhr.onload = () => {
      done();
      const body = parseJson(xhr.responseText);
      if (xhr.status >= 200 && xhr.status < 300) resolve(body as T);
      else reject(new UploadError(xhr.status, body as { message?: string } | undefined));
    };
    xhr.onerror = () => {
      done();
      reject(new UploadError());
    };
    xhr.onabort = () => {
      done();
      reject(new DOMException('Upload cancelled', 'AbortError'));
    };

    xhr.open('PUT', url);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.send(file);
  });
}
