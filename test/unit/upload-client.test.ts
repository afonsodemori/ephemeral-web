import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RETRY_DELAYS_MS, UploadError, uploadInChunks } from '../../app/utils/upload';

// The page's chunked upload (app/utils/upload.ts) against a fake server: XMLHttpRequest
// for PATCH and fetch for HEAD are stubbed, and timers are fake so the backoff takes no time.

const CHUNK = 10;

type Reply = { status: number; headers?: Record<string, string>; body?: unknown } | 'network-error';

/** A fake upload endpoint: keeps the offset like the server does, unless `next` scripts a reply. */
class FakeServer {
  offset = 0;
  patches: { offset: number; length: number }[] = [];
  heads = 0;
  /** Replies to the next PATCH requests, in order, instead of the normal behaviour. */
  next: Reply[] = [];
  /** Replies to the next HEAD requests. */
  nextHead: Reply[] = [];

  constructor(readonly size: number) {}

  patch(offset: number, length: number): Reply {
    this.patches.push({ offset, length });
    const scripted = this.next.shift();
    if (scripted) return scripted;
    if (offset !== this.offset) return { status: 409, headers: { 'Upload-Offset': String(this.offset) } };
    this.offset += length;
    const headers = { 'Upload-Offset': String(this.offset) };
    return this.offset === this.size
      ? { status: 200, headers, body: { key: 'k', size: this.size } }
      : { status: 204, headers };
  }

  head(): Reply {
    this.heads++;
    return this.nextHead.shift() ?? { status: 204, headers: { 'Upload-Offset': String(this.offset) } };
  }
}

let server: FakeServer;

class FakeXhr {
  status = 0;
  responseText = '';
  upload: { onprogress: ((event: { loaded: number; lengthComputable: boolean }) => void) | null } = {
    onprogress: null,
  };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  private headers: Record<string, string> = {};
  private requestHeaders: Record<string, string> = {};
  private aborted = false;

  open(method: string) {
    expect(method).toBe('PATCH');
  }

  setRequestHeader(name: string, value: string) {
    this.requestHeaders[name.toLowerCase()] = value;
  }

  getResponseHeader(name: string) {
    return this.headers[name] ?? null;
  }

  abort() {
    this.aborted = true;
    this.onabort?.();
  }

  send(body: Blob) {
    queueMicrotask(() => {
      if (this.aborted) return;
      this.upload.onprogress?.({ loaded: body.size, lengthComputable: true });
      const reply = server.patch(Number(this.requestHeaders['upload-offset']), body.size);
      if (reply === 'network-error') return this.onerror?.();
      this.status = reply.status;
      this.headers = reply.headers ?? {};
      this.responseText = reply.body === undefined ? '' : JSON.stringify(reply.body);
      this.onload?.();
    });
  }
}

async function fakeFetch(_url: string, init: { method: string; signal?: AbortSignal }) {
  expect(init.method).toBe('HEAD');
  if (init.signal?.aborted) throw new DOMException('aborted', 'AbortError');
  const reply = server.head();
  if (reply === 'network-error') throw new TypeError('Failed to fetch');
  return new Response(null, { status: reply.status, headers: reply.headers });
}

const fileOf = (size: number) => new File([new Uint8Array(size)], 'notes.txt');

/** Runs an upload to the end, firing the backoff timers as they come. */
async function run<T>(promise: Promise<T>): Promise<T> {
  const settled = promise.then(
    (value) => ({ value }),
    (error: unknown) => ({ error }),
  );
  await vi.runAllTimersAsync();
  const result = await settled;
  if ('error' in result) throw result.error;
  return result.value;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('XMLHttpRequest', FakeXhr);
  vi.stubGlobal('fetch', fakeFetch);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('uploadInChunks', () => {
  it('sends the file in chunks, one after another, and resolves with the last response', async () => {
    server = new FakeServer(25);
    const progress: number[] = [];

    const body = await run(uploadInChunks(fileOf(25), 'k', CHUNK, { onProgress: (f) => progress.push(f) }));

    expect(body).toEqual({ key: 'k', size: 25 });
    expect(server.patches).toEqual([
      { offset: 0, length: 10 },
      { offset: 10, length: 10 },
      { offset: 20, length: 5 },
    ]);
    expect(progress.at(-1)).toBe(1);
    expect(progress).toEqual([...progress].sort((a, b) => a - b));
  });

  it('after a network error, waits, asks HEAD for the offset and continues from it', async () => {
    server = new FakeServer(25);
    const retrying: boolean[] = [];
    // The second chunk is cut off after 4 bytes arrived.
    const patch = server.patch.bind(server);
    let cut = false;
    server.patch = (offset, length) => {
      if (!cut && offset === 10) {
        cut = true;
        server.patches.push({ offset, length });
        server.offset = 14;
        return 'network-error';
      }
      return patch(offset, length);
    };

    const body = await run(uploadInChunks(fileOf(25), 'k', CHUNK, { onRetrying: (r) => retrying.push(r) }));

    expect(body).toEqual({ key: 'k', size: 25 });
    expect(server.heads).toBe(1);
    expect(server.patches.map((p) => p.offset)).toEqual([0, 10, 14, 24]);
    expect(retrying).toEqual([true, false]);
  });

  it.each([500, 503])('retries after a %i', async (status) => {
    server = new FakeServer(5);
    server.next = [{ status }];

    await expect(run(uploadInChunks(fileOf(5), 'k', CHUNK))).resolves.toEqual({ key: 'k', size: 5 });
    expect(server.heads).toBe(1);
  });

  it('retries a 409 without an offset (another request still holds the upload)', async () => {
    server = new FakeServer(5);
    server.next = [{ status: 409, body: { message: 'This file is already being uploaded.' } }];

    await expect(run(uploadInChunks(fileOf(5), 'k', CHUNK))).resolves.toEqual({ key: 'k', size: 5 });
    expect(server.heads).toBe(1);
  });

  it('continues from the offset a 409 returns, without waiting', async () => {
    server = new FakeServer(25);
    server.offset = 20;

    await expect(run(uploadInChunks(fileOf(25), 'k', CHUNK))).resolves.toEqual({ key: 'k', size: 25 });
    expect(server.patches.map((p) => p.offset)).toEqual([0, 20]);
    expect(server.heads).toBe(0);
  });

  it('finishes with an empty chunk when HEAD says every byte arrived', async () => {
    server = new FakeServer(10);
    server.next = ['network-error'];
    server.offset = 10;

    await expect(run(uploadInChunks(fileOf(10), 'k', CHUNK))).resolves.toEqual({ key: 'k', size: 10 });
    expect(server.patches).toEqual([
      { offset: 0, length: 10 },
      { offset: 10, length: 0 },
    ]);
  });

  it('gives up after 5 retries in a row, having waited 1, 2, 4, 8 and 16 s', async () => {
    server = new FakeServer(5);
    server.next = Array.from({ length: 6 }, () => 'network-error' as const);
    const start = Date.now();

    const error = await run(uploadInChunks(fileOf(5), 'k', CHUNK)).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(UploadError);
    expect((error as UploadError).statusCode).toBeUndefined();
    expect(server.patches).toHaveLength(6);
    expect(Date.now() - start).toBe(RETRY_DELAYS_MS.reduce((a, b) => a + b, 0));
    expect(RETRY_DELAYS_MS).toEqual([1000, 2000, 4000, 8000, 16000]);
  });

  it('counts the retries again from zero after an acknowledged chunk', async () => {
    server = new FakeServer(20);
    const patch = server.patch.bind(server);
    let failures = 0;
    server.patch = (offset, length) => {
      // 5 failures before each chunk: never 6 in a row.
      if (failures < 5 || (offset === 10 && failures < 10)) {
        failures++;
        server.patches.push({ offset, length });
        return 'network-error';
      }
      return patch(offset, length);
    };

    await expect(run(uploadInChunks(fileOf(20), 'k', CHUNK))).resolves.toEqual({ key: 'k', size: 20 });
  });

  it('counts a failed HEAD as a try', async () => {
    server = new FakeServer(5);
    server.next = ['network-error'];
    server.nextHead = ['network-error', { status: 502 }];

    await expect(run(uploadInChunks(fileOf(5), 'k', CHUNK))).resolves.toEqual({ key: 'k', size: 5 });
    expect(server.heads).toBe(3);
  });

  it.each([
    [415, { message: "This file type isn't supported." }],
    [413, { message: 'The file is too large for its type.' }],
    [404, undefined],
  ])('rejects at once on a %i', async (status, body) => {
    server = new FakeServer(5);
    server.next = [{ status, body }];

    const error = await run(uploadInChunks(fileOf(5), 'k', CHUNK)).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(UploadError);
    expect(error).toMatchObject({ statusCode: status, data: body });
    expect(server.heads).toBe(0);
  });

  it('rejects with an AbortError when cancelled while waiting to retry', async () => {
    server = new FakeServer(5);
    server.next = ['network-error'];
    const controller = new AbortController();

    const upload = uploadInChunks(fileOf(5), 'k', CHUNK, {
      signal: controller.signal,
      onRetrying: (r) => r && controller.abort(),
    });

    await expect(run(upload)).rejects.toMatchObject({ name: 'AbortError' });
    expect(server.heads).toBe(0);
  });
});
