import { existsSync, mkdirSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { setup, url } from '@nuxt/test-utils/e2e';
import { describe, expect, it } from 'vitest';
import { testAuthNuxtConfig, testLogin } from '../helpers/auth';
import { testEnv } from '../helpers/env';
import {
  GPS_LATITUDE,
  gzip,
  flac,
  jpeg,
  jpegWithMetadata,
  m4a,
  mp3,
  mp4,
  ogg,
  pattern,
  pdf,
  png,
  sevenZip,
  wav,
  zip,
} from '../helpers/files';
import { hosts } from '../helpers/hosts';
import {
  AUDIO_TITLE,
  VIDEO_LOCATION,
  audio,
  probeBytes,
  topLevelBoxes,
  videoPacketsHash,
  videos,
} from '../helpers/videos';
import { request } from '../helpers/request';
import { DAY_MS, seed } from '../helpers/seed';
import { EXECUTABLE_ZIP_EXTENSIONS } from '../../shared/utils/files';
import { deriveContentKey, signContentUrl } from '../../server/utils/content-signing';

const ADMIN_SUB = 'files-admin';
const OTHER_ADMIN_SUB = 'files-admin-2';
const MAX_FILE_BYTES = 500 * 1024 * 1024;
/** NUXT_UPLOAD_CHUNK_BYTES in testEnv(). */
const CHUNK = 64 * 1024;
const TEXT_MAX_BYTES = 5 * 1024 * 1024;
const CSP = "sandbox; default-src 'none'; frame-ancestors 'none'";
// No `sandbox`: Safari's media document needs its own script (docs/decisions.md, 2026-12-07).
const MEDIA_CSP = "default-src 'none'; media-src 'self'; frame-ancestors 'none'";
const MARKDOWN_CSP =
  "sandbox allow-popups allow-popups-to-escape-sandbox; default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'";
const MARKDOWN_RENDER_MAX_BYTES = 1024 * 1024;
const HOUR_MS = 60 * 60 * 1000;

describe('file uploads', async () => {
  const env = { ...testEnv(), NUXT_ADMIN_USERS: `google:${ADMIN_SUB},google:${OTHER_ADMIN_SUB}` };
  await setup({
    env,
    nuxtConfig: {
      serverHandlers: [
        ...testAuthNuxtConfig.serverHandlers,
        {
          route: '/__test/run-purge',
          method: 'post' as const,
          handler: fileURLToPath(new URL('../fixtures/server/run-purge.ts', import.meta.url)),
        },
      ],
    },
  });

  const uploadsDir = env.NUXT_UPLOADS_DIR;
  const filePath = (key: string) => join(uploadsDir, key);
  const partialPath = (key: string) => join(uploadsDir, '.partial', key);

  function row(key: string) {
    const sqlite = new Database(env.NUXT_DATABASE_PATH);
    try {
      return sqlite.prepare('SELECT * FROM items WHERE key = ?').get(key) as Record<string, unknown> | undefined;
    } finally {
      sqlite.close();
    }
  }

  function create(body: unknown, cookie?: string) {
    return request('/api/files', {
      host: hosts.app,
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
      body: JSON.stringify(body),
    });
  }

  function patch(key: string, body: Buffer, offset: number, cookie: string, headers: http.OutgoingHttpHeaders = {}) {
    return request(`/api/files/${key}/content`, {
      host: hosts.app,
      method: 'PATCH',
      headers: { 'content-type': 'application/octet-stream', 'upload-offset': String(offset), cookie, ...headers },
      body,
    });
  }

  function head(key: string, cookie: string) {
    return request(`/api/files/${key}/content`, { host: hosts.app, method: 'HEAD', headers: { cookie } });
  }

  /** Sends `bytes` from `offset` in chunks of `CHUNK`. Returns every response, stopping at the first that isn't 204. */
  async function sendChunks(key: string, bytes: Buffer, cookie: string, offset = 0) {
    const responses = [];
    do {
      const res = await patch(key, bytes.subarray(offset, offset + CHUNK), offset, cookie);
      responses.push(res);
      if (res.status !== 204) break;
      offset = Number(res.headers['upload-offset']);
    } while (offset < bytes.length);
    return responses;
  }

  /** Creates a file and sends its bytes in chunks. `res` is the last response. */
  async function upload(cookie: string, bytes: Buffer, name = 'photo.png', extra: Record<string, unknown> = {}) {
    const created = await create({ name, size: bytes.length, ...extra }, cookie);
    expect(created.status).toBe(200);
    const { key } = JSON.parse(created.body) as { key: string };
    const responses = await sendChunks(key, bytes, cookie);
    return { key, res: responses.at(-1)! };
  }

  async function createKey(cookie: string, size: number, name = 'notes.txt') {
    const created = await create({ name, size }, cookie);
    expect(created.status).toBe(200);
    return (JSON.parse(created.body) as { key: string }).key;
  }

  const content = (key: string, method = 'GET', query = '', headers: http.OutgoingHttpHeaders = {}) =>
    request(`/${key}${query}`, { host: hosts.content, method, headers });

  /** Starts a PATCH of `body` at `offset` and sends only `first` bytes of it. The caller ends or aborts it. */
  function startPatch(key: string, body: Buffer, offset: number, first: number, cookie: string) {
    const server = new URL(url('/'));
    let req!: http.ClientRequest;
    const response = new Promise<number>((resolve, reject) => {
      req = http.request(
        {
          hostname: server.hostname,
          port: server.port,
          path: `/api/files/${key}/content`,
          method: 'PATCH',
          headers: { host: hosts.app, cookie, 'content-length': body.length, 'upload-offset': String(offset) },
        },
        (res) => {
          res.resume();
          res.on('end', () => resolve(res.statusCode ?? 0));
        },
      );
      req.on('error', reject);
    });
    req.write(body.subarray(0, first));
    return { req, response, finish: () => req.end(body.subarray(first)) };
  }

  /** Readable text, different on every line, `size` bytes long. */
  const text = (size: number) =>
    Buffer.from(
      Array.from({ length: Math.ceil(size / 16) }, (_, i) => `line ${String(i).padStart(10, '0')}\n`).join(''),
    ).subarray(0, size);

  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  describe('POST /api/files', () => {
    it('needs a session', async () => {
      expect((await create({ name: 'a.png', size: 10 })).status).toBe(401);
    });

    it('refuses users: uploads are admin-only for now', async () => {
      const { cookie, user } = await testLogin('files-user-1');

      const res = await create({ name: 'a.png', size: 10 }, cookie);

      expect(res.status).toBe(403);
      expect(JSON.parse(res.body)).toMatchObject({
        message: 'File uploads are limited to admins for now.',
        data: { code: 'uploads_admin_only' },
      });
      const sqlite = new Database(env.NUXT_DATABASE_PATH);
      try {
        expect(sqlite.prepare('SELECT COUNT(*) FROM items WHERE created_by = ?').pluck().get(user.id)).toBe(0);
      } finally {
        sqlite.close();
      }
    });

    it('reserves a key with a pending item for an admin', async () => {
      const { cookie, user } = await testLogin(ADMIN_SUB);

      const res = await create({ name: '  /tmp/My photo.png ', size: 1234 }, cookie);

      expect(res.status).toBe(200);
      const body = JSON.parse(res.body);
      expect(body).toEqual({ key: expect.stringMatching(/^[0-9A-Za-z]{7,8}$/), chunkSize: CHUNK });
      expect(row(body.key)).toMatchObject({
        kind: 'file',
        file_name: 'My photo.png',
        file_size: 1234,
        mime_type: null,
        uploaded_at: null,
        created_by: user.id,
      });
      // Pending: not served anywhere yet.
      expect((await content(body.key)).status).toBe(410);
      expect((await request(`/api/items/${body.key}`, { host: hosts.app })).status).toBe(410);
    });

    it('refuses a declared size over 500 MB with 400', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);

      expect((await create({ name: 'big.png', size: MAX_FILE_BYTES + 1 }, cookie)).status).toBe(400);
    });
  });

  describe('PATCH /api/files/:key/content', () => {
    it('stores a PNG and returns its metadata', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const bytes = png();

      const { key, res } = await upload(cookie, bytes, 'cat.png');

      expect(res.status).toBe(200);
      const body = JSON.parse(res.body);
      expect(body).toEqual({
        key,
        shortUrl: `http://${hosts.short}/${key}`,
        viewUrl: `http://${hosts.app}/view/${key}`,
        contentUrl: `http://${hosts.content}/${key}`,
        name: 'cat.png',
        size: bytes.length,
        mimeType: 'image/png',
        expiresAt: expect.any(String),
        protected: false,
        transcoding: false,
      });
      expect(row(key)).toMatchObject({ mime_type: 'image/png', file_size: bytes.length, password_hash: null });
      expect(row(key)!.uploaded_at).toEqual(expect.any(Number));
      expect(existsSync(filePath(key))).toBe(true);
      expect(existsSync(partialPath(key))).toBe(false);
    });

    it('serves the same bytes from the content host with every header', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const bytes = png();
      const { key } = await upload(cookie, bytes, 'café.png');

      const res = await content(key);

      expect(res.status).toBe(200);
      expect(res.raw.equals(bytes)).toBe(true);
      expect(res.headers).toMatchObject({
        'content-type': 'image/png',
        'content-length': String(bytes.length),
        'x-content-type-options': 'nosniff',
        'content-security-policy': CSP,
        'content-disposition': `inline; filename="cafe.png"; filename*=UTF-8''caf%C3%A9.png`,
        'cache-control': 'private, max-age=300',
        'x-robots-tag': 'noindex, nofollow',
        'referrer-policy': 'no-referrer',
        'cross-origin-resource-policy': 'cross-origin',
      });
      expect(res.headers['set-cookie']).toBeUndefined();
    });

    it('answers HEAD with the headers and no body', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const bytes = png();
      const { key } = await upload(cookie, bytes);

      const res = await content(key, 'HEAD');

      expect(res.status).toBe(200);
      expect(res.raw.length).toBe(0);
      expect(res.headers['content-type']).toBe('image/png');
      expect(res.headers['content-length']).toBe(String(bytes.length));
      expect(res.headers['content-disposition']).toMatch(/^inline; /);
    });

    it('sends ?download as an attachment under the detected type’s extension', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      // A JPEG named .png: the detected type wins.
      const { key, res: uploadRes } = await upload(cookie, jpeg(), 'holiday.png');
      expect(JSON.parse(uploadRes.body).mimeType).toBe('image/jpeg');

      const res = await content(key, 'GET', '?download');

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe('image/jpeg');
      expect(res.headers['content-disposition']).toBe(
        `attachment; filename="holiday.jpg"; filename*=UTF-8''holiday.jpg`,
      );
    });

    it('strips location and camera metadata from a JPEG before storing it', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const bytes = jpegWithMetadata({ orientation: 6 });
      expect(bytes.includes(GPS_LATITUDE)).toBe(true);

      const { key, res: uploadRes } = await upload(cookie, bytes, 'phone.jpg');

      expect(uploadRes.status).toBe(200);
      const res = await content(key);
      expect(res.status).toBe(200);
      expect(res.raw.length).toBeLessThan(bytes.length);
      expect(res.raw.includes(GPS_LATITUDE)).toBe(false);
      expect(res.raw.includes('TestCam')).toBe(false);
      expect(res.headers['content-length']).toBe(String(res.raw.length));
      expect(JSON.parse(uploadRes.body).size).toBe(res.raw.length);
      expect(row(key)!.file_size).toBe(res.raw.length);
    });

    it('refuses an image it can’t read with 415 and tombstones the item', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const bytes = jpegWithMetadata().subarray(0, 60);

      const { key, res } = await upload(cookie, bytes, 'broken.jpg');

      expect(res.status).toBe(415);
      expect(JSON.parse(res.body)).toMatchObject({
        message: "This image couldn't be read.",
        data: { code: 'file_unreadable_image' },
      });
      expect(row(key)!.purged_at).toEqual(expect.any(Number));
      expect(existsSync(filePath(key))).toBe(false);
      expect(existsSync(partialPath(key))).toBe(false);
    });

    it.each([
      [
        'an SVG',
        'bad-svg',
        'image.png',
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
      ],
      ['an SVG named .svg', 'bad-svg-name', 'image.svg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')],
      ['text named .png', 'bad-text-png', 'image.png', Buffer.from('just some text\n')],
      ['invalid UTF-8 named .txt', 'bad-utf8', 'notes.txt', Buffer.from([0x68, 0x69, 0xff, 0x0a])],
      ['a NUL byte named .txt', 'bad-nul', 'notes.txt', Buffer.from('a\u0000b\n')],
      ['valid UTF-8 HTML', 'bad-html', 'page.html', Buffer.from('<!DOCTYPE html><script>alert(1)</script>\n')],
    ])('refuses %s with 415 and tombstones the item', async (_, customKey, name, bytes) => {
      const { cookie } = await testLogin(ADMIN_SUB);

      const { key, res } = await upload(cookie, bytes, name, { customKey });

      expect(res.status).toBe(415);
      expect(JSON.parse(res.body).message).toMatch(/^This file type isn't supported\./);
      expect(JSON.parse(res.body).data).toEqual({ code: 'file_unsupported' });
      expect(key).toBe(customKey);
      expect(row(key)!.purged_at).toEqual(expect.any(Number));
      expect(existsSync(filePath(key))).toBe(false);
      expect(existsSync(partialPath(key))).toBe(false);
      expect((await content(key)).status).toBe(410);
      // The key stays used.
      expect((await create({ name: 'again.png', size: 10, customKey }, cookie)).status).toBe(409);
    });

    it('sends a file in 3 chunks (204, 204, 200) and serves identical bytes', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const bytes = text(2 * CHUNK + 1000);
      const key = await createKey(cookie, bytes.length);

      const responses = await sendChunks(key, bytes, cookie);

      expect(responses.map((r) => r.status)).toEqual([204, 204, 200]);
      expect(responses.map((r) => r.headers['upload-offset'])).toEqual([
        String(CHUNK),
        String(2 * CHUNK),
        String(bytes.length),
      ]);
      expect(JSON.parse(responses[2]!.body)).toMatchObject({ key, size: bytes.length, mimeType: 'text/plain' });
      expect(existsSync(partialPath(key))).toBe(false);
      const res = await content(key);
      expect(res.status).toBe(200);
      expect(res.raw.equals(bytes)).toBe(true);
    });

    it('answers HEAD with the offset and the declared length', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const bytes = text(CHUNK + 10);
      const key = await createKey(cookie, bytes.length);

      const before = await head(key, cookie);
      expect(before.status).toBe(204);
      expect(before.headers).toMatchObject({ 'upload-offset': '0', 'upload-length': String(bytes.length) });
      expect(before.headers['cache-control']).toBe('no-store');

      expect((await patch(key, bytes.subarray(0, CHUNK), 0, cookie)).status).toBe(204);
      const after = await head(key, cookie);
      expect(after.headers).toMatchObject({ 'upload-offset': String(CHUNK), 'upload-length': String(bytes.length) });

      // Not for someone else, nor once finished.
      expect((await head(key, (await testLogin(OTHER_ADMIN_SUB)).cookie)).status).toBe(404);
      expect((await patch(key, bytes.subarray(CHUNK), CHUNK, cookie)).status).toBe(200);
      expect((await head(key, cookie)).status).toBe(404);
    });

    it('finishes with an empty chunk a file whose bytes all arrived (the last response was lost)', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const bytes = Buffer.from('hello\n');
      const key = await createKey(cookie, bytes.length);
      writeFileSync(partialPath(key), bytes);

      expect((await head(key, cookie)).headers['upload-offset']).toBe(String(bytes.length));
      const res = await patch(key, Buffer.alloc(0), bytes.length, cookie);

      expect(res.status).toBe(200);
      expect(JSON.parse(res.body)).toMatchObject({ key, mimeType: 'text/plain', size: bytes.length });
      expect((await content(key)).raw.equals(bytes)).toBe(true);
    });

    it('refuses a wrong Upload-Offset with 409 and the real offset, and keeps the upload', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const bytes = text(CHUNK + 10);
      const key = await createKey(cookie, bytes.length);
      expect((await patch(key, bytes.subarray(0, CHUNK), 0, cookie)).status).toBe(204);

      for (const offset of [0, CHUNK + 5]) {
        const res = await patch(key, bytes.subarray(CHUNK), offset, cookie);
        expect(res.status, String(offset)).toBe(409);
        expect(res.headers['upload-offset'], String(offset)).toBe(String(CHUNK));
      }

      expect(row(key)!.purged_at).toBeNull();
      expect((await patch(key, bytes.subarray(CHUNK), CHUNK, cookie)).status).toBe(200);
    });

    it('refuses a chunk over the chunk size (413) or past the declared size (400), and keeps the upload', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const bytes = text(CHUNK + 10);
      const key = await createKey(cookie, bytes.length);

      expect((await patch(key, bytes.subarray(0, CHUNK + 1), 0, cookie)).status).toBe(413);
      expect((await patch(key, bytes.subarray(0, CHUNK), 0, cookie)).status).toBe(204);
      expect((await patch(key, Buffer.concat([bytes.subarray(CHUNK), Buffer.from('x')]), CHUNK, cookie)).status).toBe(
        400,
      );
      expect((await patch(key, bytes.subarray(CHUNK), CHUNK, cookie, { 'upload-offset': 'abc' })).status).toBe(400);

      expect(row(key)!.purged_at).toBeNull();
      expect(statSync(partialPath(key)).size).toBe(CHUNK);
      expect((await patch(key, bytes.subarray(CHUNK), CHUNK, cookie)).status).toBe(200);
      expect((await content(key)).raw.equals(bytes)).toBe(true);
    });

    it('keeps the bytes of a chunk cut off midway, and resumes from the offset HEAD reports', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const bytes = text(3 * CHUNK - 100);
      const key = await createKey(cookie, bytes.length);
      expect((await patch(key, bytes.subarray(0, CHUNK), 0, cookie)).status).toBe(204);

      const cut = startPatch(key, bytes.subarray(CHUNK, 2 * CHUNK), CHUNK, 1000, cookie);
      cut.response.catch(() => {});
      await wait(300);
      cut.req.destroy();
      // Until the server notices, the key stays locked (409, no offset). Then a wrong offset gets the real one.
      let probe = await patch(key, Buffer.alloc(0), bytes.length, cookie);
      for (let i = 0; i < 40 && probe.headers['upload-offset'] === undefined; i++) {
        await wait(50);
        probe = await patch(key, Buffer.alloc(0), bytes.length, cookie);
      }

      // Only the bytes that arrived, in order. The upload stays pending.
      const offset = Number((await head(key, cookie)).headers['upload-offset']);
      expect(offset).toBe(CHUNK + 1000);
      expect(probe.headers['upload-offset']).toBe(String(offset));
      expect(row(key)!.purged_at).toBeNull();

      expect((await sendChunks(key, bytes, cookie, offset)).map((r) => r.status)).toEqual([204, 200]);
      expect((await content(key)).raw.equals(bytes)).toBe(true);
    });

    it('refuses a second PATCH while one is in flight with 409', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const bytes = png();
      const key = await createKey(cookie, bytes.length, 'a.png');

      const first = startPatch(key, bytes, 0, 10, cookie);
      await wait(300);
      const second = await patch(key, bytes, 0, cookie);
      first.finish();

      expect(second.status).toBe(409);
      expect(second.headers['upload-offset']).toBeUndefined();
      expect(await first.response).toBe(200);
      expect((await content(key)).status).toBe(200);
    });

    it('refuses a last chunk of the wrong type with 415 and tombstones the item', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const bytes = text(CHUNK + 10);
      const key = await createKey(cookie, bytes.length, 'photo.png');

      const responses = await sendChunks(key, bytes, cookie);

      expect(responses.map((r) => r.status)).toEqual([204, 415]);
      expect(row(key)!.purged_at).toEqual(expect.any(Number));
      expect(existsSync(filePath(key))).toBe(false);
      expect(existsSync(partialPath(key))).toBe(false);
      expect((await head(key, cookie)).status).toBe(404);
    });

    it('answers 404 for someone else’s key, an unknown key and a finished file, and no longer accepts PUT', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const other = await testLogin(OTHER_ADMIN_SUB);
      const bytes = png();
      const key = await createKey(cookie, bytes.length, 'a.png');

      expect((await patch(key, bytes, 0, other.cookie)).status).toBe(404);
      // Untouched: the owner can still upload.
      expect(row(key)!.purged_at).toBeNull();
      expect((await patch(key, bytes, 0, cookie)).status).toBe(200);
      expect((await patch(key, bytes, 0, cookie)).status).toBe(404);
      expect((await patch('nope1234', bytes, 0, cookie)).status).toBe(404);

      const pending = await createKey(cookie, bytes.length, 'b.png');
      const put = await request(`/api/files/${pending}/content`, {
        host: hosts.app,
        method: 'PUT',
        headers: { 'content-type': 'application/octet-stream', cookie },
        body: bytes,
      });
      expect([404, 405]).toContain(put.status);
      expect(row(pending)!.uploaded_at).toBeNull();
    });

    it('cancels a pending upload with DELETE: tombstoned, partial file gone, key never reused', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const bytes = text(CHUNK + 10);
      const created = await create({ name: 'notes.txt', size: bytes.length, customKey: 'cancel-me' }, cookie);
      expect(created.status).toBe(200);
      const key = 'cancel-me';
      expect((await patch(key, bytes.subarray(0, CHUNK), 0, cookie)).status).toBe(204);
      expect(existsSync(partialPath(key))).toBe(true);

      // Not someone else's.
      const other = await testLogin(OTHER_ADMIN_SUB);
      const del = (c: string) =>
        request(`/api/items/${key}`, { host: hosts.app, method: 'DELETE', headers: { cookie: c } });
      expect((await del(other.cookie)).status).toBe(404);

      expect((await del(cookie)).status).toBe(204);
      expect(existsSync(partialPath(key))).toBe(false);
      expect(row(key)).toMatchObject({ file_name: null, created_by: null });
      expect(row(key)!.purged_at).toEqual(expect.any(Number));
      expect(row(key)!.deleted_at).toEqual(expect.any(Number));
      expect((await patch(key, bytes.subarray(CHUNK), CHUNK, cookie)).status).toBe(404);
      expect((await del(cookie)).status).toBe(404);
      expect((await create({ name: 'again.txt', size: 10, customKey: key }, cookie)).status).toBe(409);
    });
  });

  describe('PDF and text files', () => {
    it('stores a PDF and serves it inline as application/pdf, sandboxed and never framed', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const bytes = pdf();

      const { key, res: uploadRes } = await upload(cookie, bytes, 'report.pdf');
      expect(uploadRes.status).toBe(200);
      expect(JSON.parse(uploadRes.body).mimeType).toBe('application/pdf');

      const res = await content(key);
      expect(res.status).toBe(200);
      expect(res.raw.equals(bytes)).toBe(true);
      expect(res.headers).toMatchObject({
        'content-type': 'application/pdf',
        'content-length': String(bytes.length),
        'content-security-policy': CSP,
        'content-disposition': `inline; filename="report.pdf"; filename*=UTF-8''report.pdf`,
        'x-content-type-options': 'nosniff',
      });
    });

    it.each([
      ['notes.txt', 'Olá, mundo! Ça va? 😀\n'],
      ['notes.csv', '\ufeffname,city\nJoão,Lisboa\n'],
    ])('serves %s as UTF-8 plain text, bytes unchanged, under its own extension', async (name, text) => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const bytes = Buffer.from(text, 'utf8');

      const { key, res: uploadRes } = await upload(cookie, bytes, name);
      expect(uploadRes.status).toBe(200);
      expect(JSON.parse(uploadRes.body)).toMatchObject({ mimeType: 'text/plain', size: bytes.length, name });
      expect(row(key)).toMatchObject({ mime_type: 'text/plain', file_size: bytes.length });

      const res = await content(key);
      expect(res.status).toBe(200);
      expect(res.raw.equals(bytes)).toBe(true);
      expect(res.headers).toMatchObject({
        'content-type': 'text/plain; charset=utf-8',
        'content-length': String(bytes.length),
        'content-security-policy': CSP,
        'content-disposition': `inline; filename="${name}"; filename*=UTF-8''${name}`,
      });

      const download = await content(key, 'GET', '?download');
      expect(download.headers['content-disposition']).toBe(`attachment; filename="${name}"; filename*=UTF-8''${name}`);
    });

    it('detects a PDF named .txt by its bytes', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);

      const { key, res } = await upload(cookie, pdf(), 'notes.txt');

      expect(JSON.parse(res.body).mimeType).toBe('application/pdf');
      expect((await content(key)).headers['content-disposition']).toMatch(/filename="notes\.pdf"/);
    });

    it('refuses a text file over 5 MB with 413 and tombstones the item', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);

      const { key, res } = await upload(cookie, Buffer.alloc(TEXT_MAX_BYTES + 1, 'a'), 'big.txt');

      expect(res.status).toBe(413);
      expect(row(key)!.purged_at).toEqual(expect.any(Number));
      expect(existsSync(filePath(key))).toBe(false);
      expect(existsSync(partialPath(key))).toBe(false);
    });

    it.each([
      ['a PDF', 'view.pdf', () => pdf()],
      ['a text file', 'view.txt', () => Buffer.from('hello\n')],
    ])('links %s from its view page with Open, and never frames it', async (_, name, bytes) => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const { key } = await upload(cookie, bytes(), name);

      const page = await request(`/view/${key}`, { host: hosts.app });

      expect(page.status).toBe(200);
      expect(page.body).toContain(name);
      expect(page.body).not.toContain('<iframe');
      const open = page.body.match(new RegExp(`<a[^>]*href="http://${hosts.content}/${key}"[^>]*>`))?.[0];
      expect(open).toBeDefined();
      expect(open).toContain('target="_blank"');
      expect(open).toContain('rel="noopener noreferrer"');
      expect(page.body).toContain(`href="http://${hosts.content}/${key}?download"`);
    });
  });

  describe('Markdown files', () => {
    const source = '\ufeff# Título\n\nSee [the docs](https://example.com/docs).\n\n<script>alert(1)</script>\n';

    it('renders a .md file as a scriptless HTML page, never framed', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const { key, res: uploadRes } = await upload(cookie, Buffer.from(source), 'README.md');
      expect(JSON.parse(uploadRes.body).mimeType).toBe('text/plain');

      const res = await content(key);

      expect(res.status).toBe(200);
      expect(res.headers).toMatchObject({
        'content-type': 'text/html; charset=utf-8',
        'content-length': String(res.raw.length),
        'content-security-policy': MARKDOWN_CSP,
        'x-content-type-options': 'nosniff',
        'cache-control': 'private, max-age=300',
        'x-robots-tag': 'noindex, nofollow',
        'referrer-policy': 'no-referrer',
      });
      expect(res.body).toContain('<title>README.md</title>');
      expect(res.body).toContain('<h1>Título</h1>');
      expect(res.body).toContain(
        '<a href="https://example.com/docs" target="_blank" rel="noopener noreferrer nofollow ugc">the docs</a>',
      );
      expect(res.body).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
      expect(res.body).not.toContain('<script');

      const head = await content(key, 'HEAD');
      expect(head.status).toBe(200);
      expect(head.headers['content-type']).toBe('text/html; charset=utf-8');
      expect(head.headers['content-length']).toBe(String(res.raw.length));
      expect(head.raw.length).toBe(0);
    });

    it('sends the source with ?raw and downloads the .md with ?download', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const bytes = Buffer.from(source);
      const { key } = await upload(cookie, bytes, 'notes.markdown');

      const raw = await content(key, 'GET', '?raw');
      expect(raw.status).toBe(200);
      expect(raw.raw.equals(bytes)).toBe(true);
      expect(raw.headers).toMatchObject({
        'content-type': 'text/plain; charset=utf-8',
        'content-security-policy': CSP,
        'content-disposition': `inline; filename="notes.markdown"; filename*=UTF-8''notes.markdown`,
      });

      const download = await content(key, 'GET', '?download');
      expect(download.raw.equals(bytes)).toBe(true);
      expect(download.headers['content-type']).toBe('text/plain; charset=utf-8');
      expect(download.headers['content-disposition']).toBe(
        `attachment; filename="notes.markdown"; filename*=UTF-8''notes.markdown`,
      );
    });

    it('serves a .md over 1 MB as plain text', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const bytes = Buffer.from(`# Big\n\n${'a'.repeat(MARKDOWN_RENDER_MAX_BYTES)}\n`);
      const { key } = await upload(cookie, bytes, 'big.md');

      const res = await content(key);

      expect(res.headers['content-type']).toBe('text/plain; charset=utf-8');
      expect(res.headers['content-security-policy']).toBe(CSP);
      expect(res.raw.equals(bytes)).toBe(true);
    });

    it('keeps a .txt with Markdown syntax as plain text', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const bytes = Buffer.from(source);
      const { key } = await upload(cookie, bytes, 'notes.txt');

      const res = await content(key);

      expect(res.headers['content-type']).toBe('text/plain; charset=utf-8');
      expect(res.raw.equals(bytes)).toBe(true);
    });

    it('links a Markdown file from its view page with Preview and Raw, and never frames it', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const { key } = await upload(cookie, Buffer.from(source), 'view.md');

      const page = await request(`/view/${key}`, { host: hosts.app });

      expect(page.status).toBe(200);
      expect(page.body).not.toContain('<iframe');
      // Escaped text only on the app host: the source is never rendered there.
      expect(page.body).not.toContain('<h1>Título</h1>');
      for (const href of [`http://${hosts.content}/${key}`, `http://${hosts.content}/${key}?raw`]) {
        const link = page.body.match(new RegExp(`<a[^>]*href="${href.replace(/[?.]/g, '\\$&')}"[^>]*>`))?.[0];
        expect(link, href).toBeDefined();
        expect(link).toContain('target="_blank"');
        expect(link).toContain('rel="noopener noreferrer"');
      }
      expect(page.body).toContain('>Raw<');
      expect(page.body).toContain('>Preview<');
      expect(page.body).not.toContain('>Open<');
      expect(page.body).toContain(`href="http://${hosts.content}/${key}?download"`);
      // #102: its source, escaped, and both direct links in the Copy menu.
      expect(page.body).toContain('# Título');
      expect(page.body).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
      expect(page.body).toContain('aria-label="More copy options"');
    });

    // #102: a text file's text on its view page, escaped like a paste. Copy text when it's all there (#110).
    it('shows a text file’s text escaped on its view page, with Raw, Copy text and no Open', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const { key } = await upload(cookie, Buffer.from('a,b\n<b>1</b>,2\n'), 'table.csv');

      const api = JSON.parse((await request(`/api/items/${key}`, { host: hosts.app })).body);
      expect(api.textPreview).toEqual({ text: 'a,b\n<b>1</b>,2\n', truncated: false });

      const page = await request(`/view/${key}`, { host: hosts.app });

      expect(page.status).toBe(200);
      expect(page.body).toMatch(/<pre[^>]*>a,b\n&lt;b&gt;1&lt;\/b&gt;,2\n<\/pre>/);
      expect(page.body).not.toContain('<b>1</b>');
      const raw = page.body.match(new RegExp(`<a[^>]*href="http://${hosts.content}/${key}"[^>]*>`))?.[0];
      expect(raw).toContain('target="_blank"');
      expect(page.body).toContain('>Raw<');
      expect(page.body).not.toContain('>Open<');
      expect(page.body).not.toContain('>Preview<');
      expect(page.body).not.toContain('Showing the first');
      expect(page.body).toContain('Copy text');
    });

    it('shows only the first 100 KB of a longer text file, cut between characters', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      // 'é' is 2 bytes: the 100 KB cut falls inside the 'é' that follows 102 399 ASCII bytes.
      const bytes = Buffer.from(`${'a'.repeat(100 * 1024 - 1)}é${'z'.repeat(1000)}`);
      const { key } = await upload(cookie, bytes, 'long.txt');

      const api = JSON.parse((await request(`/api/items/${key}`, { host: hosts.app })).body);
      expect(api.textPreview).toEqual({ text: 'a'.repeat(100 * 1024 - 1), truncated: true });

      const page = await request(`/view/${key}`, { host: hosts.app });
      expect(page.body).toContain('Showing the first 100 kB.');
      expect(page.body).not.toContain('z'.repeat(10));
      // Half a file isn't copied (#110): Raw opens all of it.
      expect(page.body).not.toContain('Copy text');
    });

    it('shows no Raw link for a .md served as plain text, nor for other text', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const big = await upload(cookie, Buffer.alloc(MARKDOWN_RENDER_MAX_BYTES + 1, 'a'), 'big-view.md');
      const txt = await upload(cookie, Buffer.from('# not markdown\n'), 'view-plain.txt');

      for (const { key } of [big, txt]) {
        const page = await request(`/view/${key}`, { host: hosts.app });
        expect(page.status).toBe(200);
        expect(page.body).not.toContain(`href="http://${hosts.content}/${key}?raw"`);
      }
    });
  });

  describe('videos', () => {
    it('stores an MP4 sent in chunks, live at once, and serves it inline as video/mp4', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const bytes = videos.largeH264Mp4();
      expect(bytes.length).toBeGreaterThan(3 * CHUNK);

      // Kept as uploaded (#96): this checks the bytes served are the bytes sent.
      const { key, res } = await upload(cookie, bytes, 'clip.MP4', { keepMetadata: true });

      expect(res.status).toBe(200);
      expect(JSON.parse(res.body)).toMatchObject({
        mimeType: 'video/mp4',
        size: bytes.length,
        name: 'clip.MP4',
        transcoding: true,
      });
      const served = await content(key);
      expect(served.status).toBe(200);
      expect(served.raw.equals(bytes)).toBe(true);
      expect(served.headers).toMatchObject({
        'content-type': 'video/mp4',
        'content-length': String(bytes.length),
        'content-security-policy': MEDIA_CSP,
        'content-disposition': `inline; filename="clip.mp4"; filename*=UTF-8''clip.mp4`,
        'accept-ranges': 'bytes',
        'cache-control': 'private, max-age=300',
      });
    });

    it('stores a WebM as video/webm', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);

      const { key, res } = await upload(cookie, videos.vp9Webm(), 'clip.webm');

      expect(JSON.parse(res.body).mimeType).toBe('video/webm');
      const served = await content(key);
      expect(served.headers['content-type']).toBe('video/webm');
      expect(served.headers['content-security-policy']).toBe(MEDIA_CSP);
      expect(served.headers['content-security-policy']).not.toContain('sandbox');
      // The policy follows the class, whether the file is opened or downloaded.
      expect((await content(key, 'GET', '?download')).headers['content-security-policy']).toBe(MEDIA_CSP);
    });

    it.each([
      ['a MOV', 'IMG_0001.MOV', () => videos.hevcMov(), 'video/quicktime', 'IMG_0001.mov'],
      ['a Matroska file', 'clip.mkv', () => videos.h264Mkv(), 'video/x-matroska', 'clip.mkv'],
      ['an AVI', 'old.avi', () => videos.mpeg4Avi(), 'video/x-msvideo', 'old.avi'],
    ])('accepts %s and serves the original at once, under its own type', async (_, name, bytes, mime, served) => {
      const { cookie } = await testLogin(ADMIN_SUB);

      const { key, res } = await upload(cookie, bytes(), name, { keepMetadata: true });

      expect(res.status).toBe(200);
      expect(JSON.parse(res.body)).toMatchObject({ mimeType: mime, transcoding: true });
      const original = await content(key);
      expect(original.status).toBe(200);
      expect(original.raw.equals(bytes())).toBe(true);
      expect(original.headers['content-type']).toBe(mime);
      expect(original.headers['content-security-policy']).toBe(MEDIA_CSP);
      expect(original.headers['content-disposition']).toBe(`inline; filename="${served}"; filename*=UTF-8''${served}`);
    });

    it('refuses a video ffprobe can’t read with 415, and tombstones the item', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);

      // An `ftyp` box alone passes the magic bytes, but holds no video.
      const { key, res } = await upload(cookie, mp4(), 'broken.mp4');

      expect(res.status).toBe(415);
      expect(JSON.parse(res.body)).toMatchObject({
        message: "This video couldn't be read.",
        data: { code: 'file_unreadable_video' },
      });
      expect(row(key)!.purged_at).toEqual(expect.any(Number));
      expect(existsSync(filePath(key))).toBe(false);
      expect(existsSync(partialPath(key))).toBe(false);
    });

    it('plays a video every browser plays at once on its view page, with the browser’s player, never framed', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const { key } = await upload(cookie, videos.h264Mp4(), 'view.mp4', { keepMetadata: true });
      // Seen before the job is done, or after: either way the page has a player.
      const page = await request(`/view/${key}`, { host: hosts.app });

      expect(page.status).toBe(200);
      expect(page.body).not.toContain('<iframe');
      const video = page.body.match(/<video[^>]*>/)?.[0];
      expect(video).toBeDefined();
      expect(video).toMatch(new RegExp(`src="http://${hosts.content}/${key}(\\?transcoded)?"`));
      expect(video).toMatch(/\scontrols[\s>=]/);
      expect(video).toContain('preload="metadata"');
      expect(video).toMatch(/\splaysinline[\s>=]/);
      expect(video).not.toContain('autoplay');
      expect(page.body).not.toContain('If the video doesn&#39;t play');
      expect(page.body).toContain(`href="http://${hosts.content}/${key}?download"`);
      expect(page.body).toContain('aria-label="More copy options"');
    });
  });

  describe('transcoding (#77)', () => {
    /** Waits for a video's job to end: `done` or `failed`. */
    async function waitForJob(key: string, timeoutMs = 60_000) {
      const deadline = Date.now() + timeoutMs;
      for (;;) {
        const status = row(key)!.transcode_status;
        if (status === 'done' || status === 'failed') return status;
        if (Date.now() > deadline) throw new Error(`job still ${String(status)}`);
        await wait(100);
      }
    }

    const viewItem = async (key: string) =>
      JSON.parse((await request(`/api/items/${key}`, { host: hosts.app })).body) as Record<string, unknown> & {
        video?: Record<string, unknown>;
      };

    it('makes an H.264 MP4 of an HEVC MOV, without its location, with a poster; the item is live meanwhile', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const original = videos.hevcMov();
      expect(probeBytes(original).format.tags?.location).toBe(VIDEO_LOCATION);

      // Kept (#96): stripping is tested below; here the original must keep its location.
      const { key, res } = await upload(cookie, original, 'IMG_0001.MOV', { keepMetadata: true });

      expect(res.status).toBe(200);
      // Shared at once: the short URL leads to the page, the original downloads.
      const short = await request(`/${key}`, { host: hosts.short });
      expect(short.status).toBe(302);
      expect(short.headers.location).toBe(`http://${hosts.app}/view/${key}`);
      expect((await content(key, 'GET', '?download')).headers['content-disposition']).toMatch(/^attachment;/);
      expect((await viewItem(key)).video).toMatchObject({ originalPlayable: false });

      expect(await waitForJob(key)).toBe('done');

      const transcoded = await content(key, 'GET', '?transcoded');
      expect(transcoded.status).toBe(200);
      expect(transcoded.headers).toMatchObject({
        'content-type': 'video/mp4',
        'content-length': String(row(key)!.transcoded_size),
        'content-security-policy': MEDIA_CSP,
        'content-disposition': `inline; filename="IMG_0001.mp4"; filename*=UTF-8''IMG_0001.mp4`,
        'accept-ranges': 'bytes',
        'last-modified': new Date(row(key)!.transcoded_at as number).toUTCString(),
        'cache-control': 'private, max-age=300',
        'x-content-type-options': 'nosniff',
      });
      const probe = probeBytes(transcoded.raw);
      expect(probe.streams.map((stream) => stream.codec_name)).toEqual(['h264', 'aac']);
      expect(probe.format.tags?.location).toBeUndefined();
      const boxes = topLevelBoxes(transcoded.raw);
      expect(boxes.indexOf('moov')).toBeGreaterThan(-1);
      expect(boxes.indexOf('moov')).toBeLessThan(boxes.indexOf('mdat'));
      // The original stays exactly as uploaded.
      expect((await content(key)).raw.equals(original)).toBe(true);

      const range = await content(key, 'GET', '?transcoded', { range: 'bytes=0-9' });
      expect(range.status).toBe(206);
      expect(range.raw.equals(transcoded.raw.subarray(0, 10))).toBe(true);

      const download = await content(key, 'GET', '?transcoded&download');
      expect(download.headers['content-disposition']).toBe(
        `attachment; filename="IMG_0001.mp4"; filename*=UTF-8''IMG_0001.mp4`,
      );

      const poster = await content(key, 'GET', '?poster');
      expect(poster.status).toBe(200);
      expect(poster.headers['content-type']).toBe('image/jpeg');
      expect(poster.headers['content-security-policy']).toBe(CSP);
      expect(poster.raw.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))).toBe(true);

      expect(await viewItem(key)).toMatchObject({
        mimeType: 'video/quicktime',
        video: {
          status: 'done',
          originalPlayable: false,
          transcoded: { size: transcoded.raw.length, contentUrl: `http://${hosts.content}/${key}?transcoded` },
          posterUrl: `http://${hosts.content}/${key}?poster`,
        },
      });
      const page = await request(`/view/${key}`, { host: hosts.app });
      const player = page.body.match(/<video[^>]*>/)?.[0];
      expect(player).toContain(`src="http://${hosts.content}/${key}?transcoded"`);
      expect(player).toContain(`poster="http://${hosts.content}/${key}?poster"`);

      const list = await request('/api/items', { host: hosts.app, headers: { cookie } });
      const listed = (JSON.parse(list.body) as { key: string }[]).find((item) => item.key === key);
      expect(listed).toMatchObject({ transcodeStatus: 'done' });
    });

    it.each([
      ['an H.264 MP4 with its index at the end', 'clip.mp4', () => videos.h264Mp4(), true],
      ['an H.264 MOV', 'clip.mov', () => videos.h264Mov(), false],
    ])('only remuxes %s: the same video packets, in a new MP4', async (_, name, bytes, playable) => {
      const { cookie } = await testLogin(ADMIN_SUB);

      // Kept (#96): a stripped MP4 gets its index first, and then needs no copy.
      const { key } = await upload(cookie, bytes(), name, { keepMetadata: true });

      expect((await viewItem(key)).video).toMatchObject({ originalPlayable: playable });
      expect(await waitForJob(key)).toBe('done');
      const transcoded = await content(key, 'GET', '?transcoded');
      expect(videoPacketsHash(transcoded.raw)).toBe(videoPacketsHash(bytes()));
      expect(probeBytes(transcoded.raw).format.format_name).toContain('mp4');
    });

    it('makes no copy of an MP4 every browser already plays with its index first, only a poster', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);

      const { key, res } = await upload(cookie, videos.h264Mp4Faststart(), 'ready.mp4');

      expect(JSON.parse(res.body)).toMatchObject({ mimeType: 'video/mp4', transcoding: false });
      expect(await waitForJob(key)).toBe('done');
      expect(row(key)).toMatchObject({ needs_transcode: 0, transcoded_size: null, transcoded_at: null });
      expect(existsSync(`${filePath(key)}.transcoded.mp4`)).toBe(false);
      expect((await content(key, 'GET', '?transcoded')).status).toBe(404);
      expect((await content(key, 'GET', '?poster')).headers['content-type']).toBe('image/jpeg');
      expect((await viewItem(key)).video).toEqual({
        status: 'done',
        originalPlayable: true,
        originalCodecs: expect.stringMatching(/^avc1\.[0-9A-F]{6},mp4a\.40\.2$/),
        transcodes: false,
        transcoded: null,
        posterUrl: `http://${hosts.content}/${key}?poster`,
      });

      const page = await request(`/view/${key}`, { host: hosts.app });
      expect(page.body.match(/<video[^>]*>/)?.[0]).toContain(`src="http://${hosts.content}/${key}"`);
      const list = await request('/api/items', { host: hosts.app, headers: { cookie } });
      const listed = (JSON.parse(list.body) as { key: string }[]).find((item) => item.key === key);
      expect(listed).toMatchObject({ transcodeStatus: null });
    });

    it('gives an HEVC MP4’s codecs, so a browser that plays HEVC plays it before its copy is ready', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);

      const { key, res } = await upload(cookie, videos.hevcMp4(), 'phone.mp4');

      expect(JSON.parse(res.body)).toMatchObject({ transcoding: true });
      expect((await viewItem(key)).video).toMatchObject({
        originalPlayable: false,
        originalCodecs: expect.stringMatching(/^hvc1\.1\.6\.L\d+\.B0,mp4a\.40\.2$/),
        transcodes: true,
      });
      expect(await waitForJob(key)).toBe('done');
    });

    it.each([
      ['an AVI (MPEG-4 Part 2)', 'old.avi', () => videos.mpeg4Avi()],
      ['a VP9 WebM', 'clip.webm', () => videos.vp9Webm()],
    ])('transcodes %s to H.264 and AAC', async (_, name, bytes) => {
      const { cookie } = await testLogin(ADMIN_SUB);

      const { key } = await upload(cookie, bytes(), name);

      expect(await waitForJob(key)).toBe('done');
      const probe = probeBytes((await content(key, 'GET', '?transcoded')).raw);
      expect(probe.streams.map((stream) => stream.codec_name)).toEqual(['h264', 'aac']);
    });

    it('answers 404 for ?transcoded and ?poster until the job wrote them, and serves the original', async () => {
      // `running`: no worker takes it (only a restart puts it back in the queue).
      seed(env.NUXT_DATABASE_PATH, {
        key: 'VidRun01',
        kind: 'file',
        fileName: 'IMG_0002.MOV',
        fileSize: 3,
        mimeType: 'video/quicktime',
        transcodeStatus: 'running',
        originalPlayable: false,
      });
      writeFileSync(filePath('VidRun01'), 'abc');

      for (const query of ['?transcoded', '?poster', '?transcoded&download']) {
        const res = await content('VidRun01', 'GET', query);
        expect(res.status, query).toBe(404);
        expect(res.body, query).toBe('Not Found\n');
      }
      expect((await content('VidRun01')).status).toBe(200);
      // Not a video: the flags mean nothing, the file itself is served.
      const { cookie } = await testLogin(ADMIN_SUB);
      const { key: imageKey } = await upload(cookie, png());
      expect((await content(imageKey, 'GET', '?transcoded')).headers['content-type']).toBe('image/png');

      expect((await viewItem('VidRun01')).video).toEqual({
        status: 'running',
        originalPlayable: false,
        originalCodecs: null,
        transcodes: true,
        transcoded: null,
        posterUrl: null,
      });
    });

    it('shows a placeholder while a video browsers don’t all play is transcoded, or after it failed', async () => {
      const base = { kind: 'file' as const, fileName: 'IMG.MOV', fileSize: 3, mimeType: 'video/quicktime' };
      seed(env.NUXT_DATABASE_PATH, { ...base, key: 'VidRun02', transcodeStatus: 'running', originalPlayable: false });
      seed(env.NUXT_DATABASE_PATH, { ...base, key: 'VidFail1', transcodeStatus: 'failed', originalPlayable: false });
      seed(env.NUXT_DATABASE_PATH, {
        ...base,
        key: 'VidFail2',
        mimeType: 'video/mp4',
        transcodeStatus: 'failed',
        originalPlayable: true,
      });

      const running = await request('/view/VidRun02', { host: hosts.app });
      expect(running.body).not.toContain('<video');
      expect(running.body).toContain('This video is being transcoded for your browser.');
      expect(running.body).toContain('You can already');
      // The Download menu renders only once opened: the placeholder links the original itself.
      expect(running.body).toContain(`href="http://${hosts.content}/VidRun02?download"`);

      const failed = await request('/view/VidFail1', { host: hosts.app });
      expect(failed.body).not.toContain('<video');
      expect(failed.body).toContain('This video couldn&#39;t be transcoded.');
      expect(failed.body).toContain(`href="http://${hosts.content}/VidFail1?download"`);

      // A failure keeps a playable original playing.
      const playable = await request('/view/VidFail2', { host: hosts.app });
      expect(playable.body.match(/<video[^>]*>/)?.[0]).toContain(`src="http://${hosts.content}/VidFail2"`);
    });

    it('deletes the transcoded version and the poster with the original', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const { key } = await upload(cookie, videos.h264Mov(), 'gone.mov');
      expect(await waitForJob(key)).toBe('done');
      expect(existsSync(`${filePath(key)}.transcoded.mp4`)).toBe(true);
      expect(existsSync(`${filePath(key)}.poster.jpg`)).toBe(true);

      const res = await request(`/api/items/${key}`, { host: hosts.app, method: 'DELETE', headers: { cookie } });

      expect(res.status).toBe(204);
      expect(existsSync(filePath(key))).toBe(false);
      expect(existsSync(`${filePath(key)}.transcoded.mp4`)).toBe(false);
      expect(existsSync(`${filePath(key)}.poster.jpg`)).toBe(false);
      expect(row(key)).toMatchObject({ transcode_status: null, poster_at: null });
      expect((await content(key, 'GET', '?transcoded')).status).toBe(410);
    });

    it('serves a protected video’s versions only with the unlock’s signature', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const { key } = await upload(cookie, videos.h264Mov(), 'secret.mov', { password: 'abcdef-ghijkl-mnopqr' });
      expect(await waitForJob(key)).toBe('done');

      // Before unlocking, nothing says it's a video.
      expect((await viewItem(key)).video).toBeUndefined();
      for (const query of ['?transcoded', '?poster', '?transcoded&download']) {
        expect((await content(key, 'GET', query)).status, query).toBe(403);
      }

      const unlocked = await request(`/api/items/${key}/unlock`, {
        host: hosts.app,
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-real-ip': '203.0.113.200' },
        body: JSON.stringify({ password: 'abcdef-ghijkl-mnopqr' }),
      });
      const { contentUrl, video } = JSON.parse(unlocked.body) as {
        contentUrl: string;
        video: { transcoded: { contentUrl: string }; posterUrl: string };
      };
      expect(video.transcoded.contentUrl).toBe(`${contentUrl}&transcoded`);
      expect(video.posterUrl).toBe(`${contentUrl}&poster`);

      const fetchUrl = (href: string) => {
        const { pathname, search } = new URL(href);
        return request(`${pathname}${search}`, { host: hosts.content });
      };
      const transcoded = await fetchUrl(video.transcoded.contentUrl);
      expect(transcoded.status).toBe(200);
      expect(transcoded.headers['content-type']).toBe('video/mp4');
      expect(transcoded.headers['cache-control']).toBe('private, no-store');
      expect((await fetchUrl(video.posterUrl)).headers['content-type']).toBe('image/jpeg');
    });
  });

  describe('audio', () => {
    it.each([
      ['an MP3 (ID3)', 'song.mp3', () => mp3(), 'audio/mpeg', 'song.mp3'],
      ['an MP3 (bare frame)', 'take.MP3', () => mp3({ id3: false }), 'audio/mpeg', 'take.mp3'],
      ['an M4A', 'memo.m4a', () => m4a(), 'audio/mp4', 'memo.m4a'],
      ['an Ogg Opus', 'voice.opus', () => ogg('opus'), 'audio/ogg', 'voice.ogg'],
      ['an Ogg Vorbis', 'track.ogg', () => ogg('vorbis'), 'audio/ogg', 'track.ogg'],
      ['a WAV', 'beep.wav', () => wav(), 'audio/wav', 'beep.wav'],
      ['a FLAC', 'album.flac', () => flac(), 'audio/flac', 'album.flac'],
    ])('stores %s and serves it inline as its type', async (_, name, bytes, mime, downloadAs) => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const sent = bytes();

      // Only headers, which ffmpeg can't read: kept as uploaded (#96), so it never runs.
      const { key, res } = await upload(cookie, sent, name, { keepMetadata: true });

      expect(res.status).toBe(200);
      expect(JSON.parse(res.body)).toMatchObject({ mimeType: mime, size: sent.length, name });
      const served = await content(key);
      expect(served.status).toBe(200);
      expect(served.raw.equals(sent)).toBe(true);
      expect(served.headers).toMatchObject({
        'content-type': mime,
        'content-security-policy': MEDIA_CSP,
        'content-disposition': `inline; filename="${downloadAs}"; filename*=UTF-8''${downloadAs}`,
        'accept-ranges': 'bytes',
      });
    });

    it('answers a Range request on an audio file with 206', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const bytes = mp3({ padding: 1000 });
      const { key } = await upload(cookie, bytes, 'seek.mp3', { keepMetadata: true });

      const res = await content(key, 'GET', '', { range: 'bytes=100-199' });

      expect(res.status).toBe(206);
      expect(res.headers['content-type']).toBe('audio/mpeg');
      expect(res.headers['content-security-policy']).toBe(MEDIA_CSP);
      expect(res.headers['content-range']).toBe(`bytes 100-199/${bytes.length}`);
      expect(res.raw.equals(bytes.subarray(100, 200))).toBe(true);
    });

    it('refuses an Ogg Theora video with the 415 that lists the formats, and tombstones the item', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);

      const { key, res } = await upload(cookie, Buffer.concat([ogg('theora'), pattern(100)]), 'clip.ogv');

      expect(res.status).toBe(415);
      expect(JSON.parse(res.body).message).toContain('Audio: MP3, M4A, Ogg (Vorbis, Opus), WAV, FLAC.');
      expect(row(key)!.purged_at).toEqual(expect.any(Number));
    });

    it('plays audio on its view page with the browser’s player, never framed', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const { key } = await upload(cookie, mp3(), 'view.mp3', { keepMetadata: true });

      const page = await request(`/view/${key}`, { host: hosts.app });

      expect(page.status).toBe(200);
      expect(page.body).not.toContain('<iframe');
      expect(page.body).not.toContain('<video');
      const audio = page.body.match(/<audio[^>]*>/)?.[0];
      expect(audio).toBeDefined();
      expect(audio).toContain(`src="http://${hosts.content}/${key}"`);
      expect(audio).toMatch(/\scontrols[\s>=]/);
      expect(audio).toContain('preload="metadata"');
      expect(audio).not.toContain('autoplay');
      expect(page.body).toContain(`href="http://${hosts.content}/${key}?download"`);
    });
  });

  describe('metadata (#96)', () => {
    /** Waits for a video's job to end, so it doesn't run into the next test's. */
    async function settle(key: string) {
      for (let i = 0; i < 600 && ['queued', 'running'].includes(String(row(key)!.transcode_status)); i++)
        await wait(100);
    }

    it('keeps a JPEG’s metadata when the uploader chose to, and strips it with keepMetadata false', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const bytes = jpegWithMetadata({ orientation: 6 });

      const kept = await upload(cookie, bytes, 'kept.jpg', { keepMetadata: true });
      expect(kept.res.status).toBe(200);
      expect((await content(kept.key)).raw.equals(bytes)).toBe(true);
      expect(row(kept.key)).toMatchObject({ keep_metadata: 1, file_size: bytes.length });

      const stripped = await upload(cookie, bytes, 'stripped.jpg', { keepMetadata: false });
      const served = (await content(stripped.key)).raw;
      expect(served.includes(GPS_LATITUDE)).toBe(false);
      expect(row(stripped.key)).toMatchObject({ keep_metadata: 0, file_size: served.length });
    });

    it('keeps a kept image that the stripper couldn’t read: it never walks it', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const bytes = jpegWithMetadata().subarray(0, 60);

      const { key, res } = await upload(cookie, bytes, 'odd.jpg', { keepMetadata: true });

      expect(res.status).toBe(200);
      expect((await content(key)).raw.equals(bytes)).toBe(true);
    });

    it.each([
      ['keepMetadata false', { keepMetadata: false }],
      ['keepMetadata omitted', {}],
    ])('strips a MOV’s location by remuxing it (%s): same packets, same type, live', async (_, extra) => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const original = videos.hevcMov();
      expect(probeBytes(original).format.tags?.location).toBe(VIDEO_LOCATION);

      const { key, res } = await upload(cookie, original, 'IMG_0002.MOV', extra);

      expect(res.status).toBe(200);
      const served = await content(key);
      expect(served.headers['content-type']).toBe('video/quicktime');
      expect(served.raw.equals(original)).toBe(false);
      const probe = probeBytes(served.raw);
      expect(probe.format.tags?.location).toBeUndefined();
      expect(probe.format.tags?.encoder).toBeUndefined();
      expect(probe.streams.map((stream) => stream.codec_name)).toEqual(['hevc', 'aac']);
      expect(videoPacketsHash(served.raw)).toBe(videoPacketsHash(original));
      expect(JSON.parse(res.body).size).toBe(served.raw.length);
      expect(row(key)!.file_size).toBe(served.raw.length);
      expect(existsSync(`${partialPath(key)}.stripped`)).toBe(false);
      await settle(key);
    });

    it('puts a stripped MP4’s index first, so a video every browser plays needs no copy', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const original = videos.h264Mp4();
      expect(topLevelBoxes(original).indexOf('moov')).toBeGreaterThan(topLevelBoxes(original).indexOf('mdat'));

      const { key, res } = await upload(cookie, original, 'clip.mp4');

      expect(JSON.parse(res.body)).toMatchObject({ mimeType: 'video/mp4', transcoding: false });
      const boxes = topLevelBoxes((await content(key)).raw);
      expect(boxes.indexOf('moov')).toBeLessThan(boxes.indexOf('mdat'));
      await settle(key);
    });

    it.each([
      ['an MP3', 'tagged.mp3', () => audio.mp3WithTags(), 'audio/mpeg'],
      ['a FLAC', 'tagged.flac', () => audio.flacWithTags(), 'audio/flac'],
      ['an M4A', 'tagged.m4a', () => audio.m4aWithTags(), 'audio/mp4'],
    ])('strips %s’s tags and cover art, or keeps them', async (_, name, bytes, mime) => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const original = bytes();
      expect(probeBytes(original).format.tags?.title).toBe(AUDIO_TITLE);

      const kept = await upload(cookie, original, name, { keepMetadata: true });
      expect((await content(kept.key)).raw.equals(original)).toBe(true);

      const stripped = await upload(cookie, original, name, { keepMetadata: false });
      expect(stripped.res.status).toBe(200);
      const served = await content(stripped.key);
      expect(served.headers['content-type']).toBe(mime);
      const probe = probeBytes(served.raw);
      expect(probe.format.tags?.title).toBeUndefined();
      expect(probe.streams.map((stream) => stream.codec_type)).toEqual(['audio']);
      expect(row(stripped.key)!.file_size).toBe(served.raw.length);
    });

    it('refuses audio ffmpeg can’t read when stripping, with 415, and leaves no file behind', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);

      const { key, res } = await upload(cookie, mp3({ padding: 100 }), 'broken.mp3');

      expect(res.status).toBe(415);
      expect(JSON.parse(res.body)).toMatchObject({
        message: "This audio file couldn't be read.",
        data: { code: 'file_unreadable_audio' },
      });
      expect(row(key)!.purged_at).toEqual(expect.any(Number));
      expect(existsSync(partialPath(key))).toBe(false);
      expect(existsSync(`${partialPath(key)}.stripped`)).toBe(false);
    });
  });

  describe('archives', () => {
    it.each([
      ['a zip', 'bundle.zip', () => zip(), 'application/zip', 'bundle.zip'],
      ['a zip-based document', 'report.docx', () => zip(), 'application/zip', 'report.docx'],
      ['a tar.gz', 'backup.tar.gz', () => gzip(), 'application/gzip', 'backup.tar.gz'],
      ['a 7z', 'site.7z', () => sevenZip(), 'application/x-7z-compressed', 'site.7z'],
    ])('stores %s and always serves it as an attachment', async (_, name, bytes, mime, downloadAs) => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const sent = bytes();

      const { key, res } = await upload(cookie, sent, name);

      expect(res.status).toBe(200);
      expect(JSON.parse(res.body)).toMatchObject({ mimeType: mime, size: sent.length, name });
      const disposition = `attachment; filename="${downloadAs}"; filename*=UTF-8''${downloadAs}`;
      for (const query of ['', '?download']) {
        const served = await content(key, 'GET', query);
        expect(served.status).toBe(200);
        expect(served.raw.equals(sent)).toBe(true);
        expect(served.headers).toMatchObject({
          'content-type': mime,
          'content-disposition': disposition,
          'x-content-type-options': 'nosniff',
          'content-security-policy': CSP,
        });
        expect(served.headers['content-security-policy']).toContain('sandbox');
      }
      expect((await content(key, 'HEAD')).headers['content-disposition']).toBe(disposition);
    });

    it.each(['app.apk', 'lib.JAR', 'archive.zip.html'])(
      'refuses a zip named %s with the 415 that lists the refused extensions, and tombstones the item',
      async (name) => {
        const { cookie } = await testLogin(ADMIN_SUB);

        const { key, res } = await upload(cookie, zip(), name);

        expect(res.status).toBe(415);
        const extensions = EXECUTABLE_ZIP_EXTENSIONS.map((extension) => `.${extension}`);
        // The English message as before #106, and the code with the extensions as a plain list.
        expect(JSON.parse(res.body)).toEqual(
          expect.objectContaining({
            message: `Zip files with these extensions aren't accepted, because they would download as apps, scripts or web pages: ${extensions.join(', ')}.`,
            data: { code: 'file_executable_zip', params: { extensions } },
          }),
        );
        expect(extensions).toContain('.apk');
        expect(row(key)!.purged_at).toEqual(expect.any(Number));
        expect(existsSync(filePath(key))).toBe(false);
        expect(existsSync(partialPath(key))).toBe(false);
      },
    );

    it('keeps a zip named with an executable extension before .zip', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);

      const { key, res } = await upload(cookie, zip(), 'page.html.zip');

      expect(res.status).toBe(200);
      expect((await content(key)).headers['content-disposition']).toBe(
        `attachment; filename="page.html.zip"; filename*=UTF-8''page.html.zip`,
      );
    });

    it('shows an archive card on its view page: Download, never a preview', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const { key } = await upload(cookie, zip(), 'view.zip');

      const page = await request(`/view/${key}`, { host: hosts.app });

      expect(page.status).toBe(200);
      expect(page.body).toContain(`href="http://${hosts.content}/${key}?download"`);
      expect(page.body).toContain('ZIP archive');
      // The page's content, not the layout: the footer's language select shows a flag.
      const main = page.body.match(/<main[\s\S]*<\/main>/)?.[0] ?? '';
      expect(main).toContain('ZIP archive');
      expect(main).not.toContain('<iframe');
      expect(main).not.toContain('<img');
      expect(main).not.toContain('<video');
      expect(main).not.toContain('<audio');
      expect(main).not.toContain('>Open<');
    });
  });

  describe('Range requests', () => {
    const SIZE = 1000;

    /** A finished text file of `SIZE` bytes, different on every line, and its bytes. */
    async function rangedFile() {
      const { cookie } = await testLogin(ADMIN_SUB);
      const bytes = Buffer.from(text(SIZE));
      const { key } = await upload(cookie, bytes, 'ranged.txt');
      return { key, bytes };
    }

    it('sends Accept-Ranges and Last-Modified (the upload time) with the whole file', async () => {
      const { key } = await rangedFile();

      for (const method of ['GET', 'HEAD']) {
        const res = await content(key, method);
        expect(res.status, method).toBe(200);
        expect(res.headers['accept-ranges'], method).toBe('bytes');
        expect(res.headers['last-modified'], method).toBe(new Date(row(key)!.uploaded_at as number).toUTCString());
        expect(res.headers['content-range'], method).toBeUndefined();
      }
    });

    it('answers bytes=0-9 with 206, the first 10 bytes and Content-Range, keeping every header', async () => {
      const { key, bytes } = await rangedFile();

      const res = await content(key, 'GET', '', { range: 'bytes=0-9' });

      expect(res.status).toBe(206);
      expect(res.raw.equals(bytes.subarray(0, 10))).toBe(true);
      expect(res.headers).toMatchObject({
        'content-range': `bytes 0-9/${SIZE}`,
        'content-length': '10',
        'content-type': 'text/plain; charset=utf-8',
        'content-security-policy': CSP,
        'x-content-type-options': 'nosniff',
        'content-disposition': `inline; filename="ranged.txt"; filename*=UTF-8''ranged.txt`,
        'accept-ranges': 'bytes',
        'cross-origin-resource-policy': 'cross-origin',
      });
    });

    it('answers a suffix (bytes=-5) and an open range (bytes=990-) from the end', async () => {
      const { key, bytes } = await rangedFile();

      const suffix = await content(key, 'GET', '', { range: 'bytes=-5' });
      expect(suffix.status).toBe(206);
      expect(suffix.raw.equals(bytes.subarray(SIZE - 5))).toBe(true);
      expect(suffix.headers['content-range']).toBe(`bytes ${SIZE - 5}-${SIZE - 1}/${SIZE}`);

      const open = await content(key, 'GET', '', { range: 'bytes=990-' });
      expect(open.status).toBe(206);
      expect(open.raw.equals(bytes.subarray(990))).toBe(true);
      expect(open.headers['content-length']).toBe('10');
    });

    it('serves a range of a video, and of a download', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const bytes = videos.largeH264Mp4();
      const { key } = await upload(cookie, bytes, 'seek.mp4', { keepMetadata: true });

      const res = await content(key, 'GET', '', { range: `bytes=${CHUNK}-${CHUNK + 99}` });
      expect(res.status).toBe(206);
      expect(res.raw.equals(bytes.subarray(CHUNK, CHUNK + 100))).toBe(true);
      expect(res.headers['content-type']).toBe('video/mp4');

      const download = await content(key, 'GET', '?download', { range: 'bytes=0-15' });
      expect(download.status).toBe(206);
      expect(download.raw.equals(bytes.subarray(0, 16))).toBe(true);
      expect(download.headers['content-disposition']).toMatch(/^attachment; /);
    });

    it('answers 416 with Content-Range: bytes */size when the start is past the end', async () => {
      const { key } = await rangedFile();

      const res = await content(key, 'GET', '', { range: 'bytes=999999999-' });

      expect(res.status).toBe(416);
      expect(res.headers['content-range']).toBe(`bytes */${SIZE}`);
      expect(res.headers['content-type']).toBe('text/plain; charset=utf-8');
      expect(res.body).toBe('Range Not Satisfiable\n');
    });

    it.each([
      ['two ranges', { range: 'bytes=0-1,5-6' }],
      ['bad syntax', { range: 'bytes=abc' }],
      ['another unit', { range: 'items=0-1' }],
      ['a start after the end', { range: 'bytes=9-0' }],
      ['an If-Range that isn’t Last-Modified', { range: 'bytes=0-9', 'if-range': 'Sat, 05 Dec 2026 00:00:00 GMT' }],
      ['an If-Range entity tag', { range: 'bytes=0-9', 'if-range': '"abc"' }],
    ])('ignores %s and sends the whole file with 200', async (_, headers) => {
      const { key, bytes } = await rangedFile();

      const res = await content(key, 'GET', '', headers);

      expect(res.status).toBe(200);
      expect(res.raw.equals(bytes)).toBe(true);
      expect(res.headers['content-length']).toBe(String(SIZE));
      expect(res.headers['content-range']).toBeUndefined();
    });

    it('honors a range whose If-Range matches Last-Modified', async () => {
      const { key, bytes } = await rangedFile();
      const lastModified = (await content(key, 'HEAD')).headers['last-modified']!;

      const res = await content(key, 'GET', '', { range: 'bytes=0-9', 'if-range': lastModified });

      expect(res.status).toBe(206);
      expect(res.raw.equals(bytes.subarray(0, 10))).toBe(true);
    });

    it('answers HEAD with a range with the 206 headers and no body', async () => {
      const { key } = await rangedFile();

      const res = await content(key, 'HEAD', '', { range: 'bytes=0-9' });

      expect(res.status).toBe(206);
      expect(res.raw.length).toBe(0);
      expect(res.headers['content-range']).toBe(`bytes 0-9/${SIZE}`);
      expect(res.headers['content-length']).toBe('10');
    });

    it('sends a rendered Markdown page whole, without Accept-Ranges, and ranges its ?raw source', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const source = Buffer.from('# Title\n\nSome text.\n');
      const { key } = await upload(cookie, source, 'ranged.md');

      const page = await content(key, 'GET', '', { range: 'bytes=0-9' });
      expect(page.status).toBe(200);
      expect(page.headers['content-type']).toBe('text/html; charset=utf-8');
      expect(page.headers['accept-ranges']).toBeUndefined();

      const raw = await content(key, 'GET', '?raw', { range: 'bytes=0-6' });
      expect(raw.status).toBe(206);
      expect(raw.body).toBe('# Title');
    });
  });

  describe('password-protected files', () => {
    const PASSWORD = 'abcdef-ghijkl-mnopqr';
    const EXPIRED_MESSAGE = "This link has expired or is invalid. Open the item's page again.\n";
    const contentKey = deriveContentKey(env.NUXT_APP_SECRET);
    const nowSeconds = () => Math.floor(Date.now() / 1000);
    // Each unlock gets its own IP, so the unlock rate limit of one test never affects another.
    let ipCounter = 0;

    const unlock = (key: string, password: string) =>
      request(`/api/items/${key}/unlock`, {
        host: hosts.app,
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-real-ip': `203.0.113.${++ipCounter}` },
        body: JSON.stringify({ password }),
      });

    /** GET (or `method`) a content URL as given, on the content host. */
    const fetchContent = (contentUrl: string, method = 'GET', headers: http.OutgoingHttpHeaders = {}) => {
      const { pathname, search } = new URL(contentUrl);
      return request(`${pathname}${search}`, { host: hosts.content, method, headers });
    };

    const signedUrl = (key: string, exp: number) => signContentUrl(`http://${hosts.content}`, key, exp, contentKey);

    async function uploadProtected(bytes: Buffer, name: string, extra: Record<string, unknown> = {}) {
      const { cookie } = await testLogin(ADMIN_SUB);
      const { key, res } = await upload(cookie, bytes, name, { password: PASSWORD, ...extra });
      expect(res.status).toBe(200);
      return { key, cookie, created: JSON.parse(res.body) as { protected: boolean } };
    }

    it('stores only a hash, and says the upload is protected', async () => {
      const { key, created } = await uploadProtected(png(), 'secret.png');

      expect(created.protected).toBe(true);
      const hash = row(key)!.password_hash as string;
      expect(hash).toBeTruthy();
      expect(hash).not.toContain(PASSWORD);
    });

    it('never serves the bytes without a signature, `?download` included', async () => {
      const { key } = await uploadProtected(png(), 'secret.png');

      for (const query of ['', '?download', '?raw', '?exp=&sig=', `?exp=${nowSeconds() + 60}&sig=junk`]) {
        const res = await content(key, 'GET', query);
        expect(res.status, query).toBe(403);
        expect(res.headers['content-type'], query).toBe('text/plain; charset=utf-8');
        expect(res.headers['cache-control'], query).toBe('no-store');
        expect(res.body, query).toBe(EXPIRED_MESSAGE);
      }
      expect((await content(key, 'HEAD')).status).toBe(403);
    });

    it('returns metadata without the name, size or type, and lists the file as protected', async () => {
      const { key, cookie } = await uploadProtected(png(), 'salary-2026.png');

      const view = await request(`/api/items/${key}`, { host: hosts.app });
      expect(view.status).toBe(200);
      expect(JSON.parse(view.body)).toEqual({
        key,
        kind: 'file',
        protected: true,
        createdAt: expect.any(String),
        expiresAt: expect.any(String),
        owned: false,
      });

      const list = await request('/api/items', { host: hosts.app, headers: { cookie } });
      const listed = (JSON.parse(list.body) as { key: string }[]).find((item) => item.key === key);
      expect(listed).toMatchObject({ kind: 'file', protected: true, fileName: 'salary-2026.png' });
    });

    it('gives its owner the signed URL without the password (#100)', async () => {
      const bytes = png();
      const { key, cookie } = await uploadProtected(bytes, 'secret.png');

      const view = await request(`/api/items/${key}`, { host: hosts.app, headers: { cookie } });

      expect(view.status).toBe(200);
      const body = JSON.parse(view.body) as { owned: boolean; unlocked: Record<string, string> };
      expect(body).toMatchObject({ key, kind: 'file', protected: true, owned: true });
      expect(body.unlocked).toEqual({
        kind: 'file',
        name: 'secret.png',
        size: bytes.length,
        mimeType: 'image/png',
        contentUrl: expect.stringMatching(new RegExp(`^http://${hosts.content}/${key}\\?exp=\\d+&sig=[\\w-]{43}$`)),
        contentUrlExpiresAt: expect.any(String),
      });
      const served = await fetchContent(body.unlocked.contentUrl!);
      expect(served.status).toBe(200);
      expect(served.raw.equals(bytes)).toBe(true);
    });

    it('server-renders the unlock form, with no content URL and no name', async () => {
      const { key } = await uploadProtected(png(), 'salary-2026.png');

      const page = await request(`/view/${key}`, { host: hosts.app });

      expect(page.status).toBe(200);
      expect(page.body).toContain('This file is password protected');
      expect(page.body).toContain('type="password"');
      expect(page.body).not.toContain(`${hosts.content}/${key}`);
      expect(page.body).not.toContain('salary-2026');
      expect(page.body).not.toContain('Copy direct link');
      expect(page.body).not.toContain('aria-label="More copy options"');
    });

    it('gives a protected text file’s preview only after the unlock (#102)', async () => {
      const { key } = await uploadProtected(Buffer.from('secret notes\n'), 'notes.txt');

      const before = await request(`/api/items/${key}`, { host: hosts.app });
      expect(before.body).not.toContain('secret notes');

      const res = await unlock(key, PASSWORD);
      expect(res.status).toBe(200);
      expect(JSON.parse(res.body).textPreview).toEqual({ text: 'secret notes\n', truncated: false });
    });

    it('unlocks into a signed URL that serves the bytes, uncached, as an attachment with `&download`', async () => {
      const bytes = png();
      const { key } = await uploadProtected(bytes, 'secret.png');

      expect((await unlock(key, 'wrong-password')).status).toBe(403);

      const res = await unlock(key, PASSWORD);
      expect(res.status).toBe(200);
      const unlocked = JSON.parse(res.body) as Record<string, string>;
      expect(unlocked).toEqual({
        kind: 'file',
        name: 'secret.png',
        size: bytes.length,
        mimeType: 'image/png',
        contentUrl: expect.stringMatching(new RegExp(`^http://${hosts.content}/${key}\\?exp=\\d+&sig=[\\w-]{43}$`)),
        contentUrlExpiresAt: expect.any(String),
      });
      // 4 hours from now, give or take the test's own time.
      const exp = Number(new URL(unlocked.contentUrl!).searchParams.get('exp'));
      expect(exp).toBeGreaterThan(nowSeconds() + 4 * 3600 - 60);
      expect(exp).toBeLessThanOrEqual(nowSeconds() + 4 * 3600);
      expect(new Date(unlocked.contentUrlExpiresAt!).getTime()).toBe(exp * 1000);

      const file = await fetchContent(unlocked.contentUrl!);
      expect(file.status).toBe(200);
      expect(file.raw.equals(bytes)).toBe(true);
      expect(file.headers['cache-control']).toBe('private, no-store');
      expect(file.headers['referrer-policy']).toBe('no-referrer');
      expect(file.headers['content-security-policy']).toBe(CSP);
      expect(file.headers['content-disposition']).toMatch(/^inline;/);

      const download = await fetchContent(`${unlocked.contentUrl}&download`);
      expect(download.status).toBe(200);
      expect(download.headers['content-disposition']).toMatch(/^attachment;/);
      expect(download.headers['cache-control']).toBe('private, no-store');

      const range = await fetchContent(unlocked.contentUrl!, 'GET', { range: 'bytes=0-9' });
      expect(range.status).toBe(206);
      expect(range.headers['content-range']).toBe(`bytes 0-9/${bytes.length}`);
      expect(range.raw.equals(bytes.subarray(0, 10))).toBe(true);
    });

    it('never signs past the item’s expiry', async () => {
      const { key } = await uploadProtected(png(), 'soon.png', { expiry: '1h' });

      const unlocked = JSON.parse((await unlock(key, PASSWORD)).body) as { contentUrlExpiresAt: string };
      const expiresAt = new Date(row(key)!.expires_at as number).getTime();

      expect(new Date(unlocked.contentUrlExpiresAt).getTime()).toBeLessThanOrEqual(expiresAt);
      expect(new Date(unlocked.contentUrlExpiresAt).getTime()).toBeGreaterThan(expiresAt - 1000);
    });

    it('refuses an expired signature and one made for another key', async () => {
      const { key } = await uploadProtected(png(), 'secret.png');
      const { key: otherKey } = await uploadProtected(png(), 'other.png');

      const expired = await fetchContent(signedUrl(key, nowSeconds() - 1));
      expect(expired.status).toBe(403);
      expect(expired.body).toBe(EXPIRED_MESSAGE);

      const forOther = new URL(signedUrl(otherKey, nowSeconds() + 3600));
      expect((await fetchContent(`http://${hosts.content}/${key}${forOther.search}`)).status).toBe(403);

      // The same signature, for its own key, works.
      expect((await fetchContent(forOther.href)).status).toBe(200);
    });

    it('serves an unprotected file whatever `exp` and `sig` say', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const { key } = await upload(cookie, png());

      const res = await content(key, 'GET', '?exp=junk&sig=junk');

      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toBe('private, max-age=300');
    });

    it('wipes the password hash on owner delete', async () => {
      const { key, cookie } = await uploadProtected(png(), 'secret.png');

      const res = await request(`/api/items/${key}`, { host: hosts.app, method: 'DELETE', headers: { cookie } });

      expect(res.status).toBe(204);
      expect(row(key)).toMatchObject({ password_hash: null, file_name: null });
      expect((await fetchContent(signedUrl(key, nowSeconds() + 3600))).status).toBe(410);
    });
  });

  describe('content host', () => {
    it('answers 410 for an expired file', async () => {
      seed(env.NUXT_DATABASE_PATH, {
        key: 'ExpFile1',
        kind: 'file',
        fileName: 'old.png',
        fileSize: 3,
        mimeType: 'image/png',
        expiresAt: Date.now() - 1000,
      });
      writeFileSync(filePath('ExpFile1'), 'abc');

      const res = await content('ExpFile1');

      expect(res.status).toBe(410);
      expect(res.headers['content-type']).toBe('text/plain; charset=utf-8');
      expect(res.body).toBe('Gone\n');
    });

    it('answers a plain-text 404 for an unknown key, a link and a non-key path', async () => {
      seed(env.NUXT_DATABASE_PATH, { key: 'LinkKey1' });

      for (const path of ['/unknown1', '/LinkKey1', '/a/b', '/a.png']) {
        const res = await request(path, { host: hosts.content });
        expect(res.status, path).toBe(404);
        expect(res.headers['content-type'], path).toBe('text/plain; charset=utf-8');
        expect(res.body, path).toBe('Not Found\n');
      }
    });
  });

  describe('app and short hosts', () => {
    it('sends a file’s short URL to its view page', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const { key } = await upload(cookie, png());

      const res = await request(`/${key}`, { host: hosts.short });

      expect(res.status).toBe(302);
      expect(res.headers.location).toBe(`http://${hosts.app}/view/${key}`);
    });

    it('returns the file’s metadata to the view page and lists it on the dashboard', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const bytes = png();
      const { key } = await upload(cookie, bytes, 'listed.png');

      const view = await request(`/api/items/${key}`, { host: hosts.app });
      expect(view.status).toBe(200);
      expect(JSON.parse(view.body)).toEqual({
        key,
        kind: 'file',
        protected: false,
        name: 'listed.png',
        size: bytes.length,
        mimeType: 'image/png',
        contentUrl: `http://${hosts.content}/${key}`,
        createdAt: expect.any(String),
        expiresAt: expect.any(String),
        owned: false,
      });

      const page = await request(`/view/${key}`, { host: hosts.app });
      expect(page.status).toBe(200);
      expect(page.body).toContain('listed.png');
      expect(page.body).toContain(`src="http://${hosts.content}/${key}"`);
      expect(page.body).toContain(`href="http://${hosts.content}/${key}?download"`);

      const list = await request('/api/items', { host: hosts.app, headers: { cookie } });
      const listed = (JSON.parse(list.body) as { key: string }[]).find((item) => item.key === key);
      expect(listed).toMatchObject({
        kind: 'file',
        fileName: 'listed.png',
        fileSize: bytes.length,
        mimeType: 'image/png',
      });
    });

    it('deletes the bytes on owner delete', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const { key } = await upload(cookie, png());
      expect(existsSync(filePath(key))).toBe(true);

      const res = await request(`/api/items/${key}`, { host: hosts.app, method: 'DELETE', headers: { cookie } });

      expect(res.status).toBe(204);
      expect(existsSync(filePath(key))).toBe(false);
      expect(row(key)).toMatchObject({ file_name: null, mime_type: null });
      expect((await content(key)).status).toBe(410);
    });
  });

  describe('items:purge', () => {
    it('deletes expired files, uploads idle for 24 hours and orphans', async () => {
      const now = Date.now();
      seed(env.NUXT_DATABASE_PATH, {
        key: 'PurgeExp',
        kind: 'file',
        fileName: 'gone.png',
        fileSize: 3,
        mimeType: 'image/png',
        expiresAt: now - 1000,
      });
      // Pending files: idle since their partial file's mtime, or since created_at without one.
      const pending = (key: string, createdAt: number) =>
        seed(env.NUXT_DATABASE_PATH, {
          key,
          kind: 'file',
          fileName: 'stuck.png',
          fileSize: 3,
          uploadedAt: null,
          createdAt,
        });
      pending('PurgeAbn', now - 30 * HOUR_MS); // last chunk 25 hours ago
      pending('PurgeNew', now - 30 * HOUR_MS); // last chunk 1 hour ago
      pending('PurgeNoB', now - 25 * HOUR_MS); // no byte yet, created 25 hours ago
      pending('PurgeNoN', now - HOUR_MS); // no byte yet, created 1 hour ago
      seed(env.NUXT_DATABASE_PATH, {
        key: 'PurgeLiv',
        kind: 'file',
        fileName: 'kept.png',
        fileSize: 3,
        mimeType: 'image/png',
        expiresAt: now + DAY_MS,
      });
      mkdirSync(join(uploadsDir, '.partial'), { recursive: true });
      writeFileSync(filePath('PurgeExp'), 'abc');
      writeFileSync(partialPath('PurgeAbn'), 'ab');
      writeFileSync(partialPath('PurgeNew'), 'ab');
      const ago = (ms: number) => new Date(now - ms);
      utimesSync(partialPath('PurgeAbn'), ago(25 * HOUR_MS), ago(25 * HOUR_MS));
      utimesSync(partialPath('PurgeNew'), ago(HOUR_MS), ago(HOUR_MS));
      writeFileSync(filePath('PurgeLiv'), 'abc');
      // Orphans: no item behind them.
      writeFileSync(filePath('Orphan01'), 'abc');
      writeFileSync(partialPath('Orphan02'), 'abc');
      // A video's derived files (#77): kept while their item is live, partial ones only while its job runs.
      seed(env.NUXT_DATABASE_PATH, {
        key: 'PurgeRun',
        kind: 'file',
        fileName: 'clip.mov',
        fileSize: 3,
        mimeType: 'video/quicktime',
        transcodeStatus: 'running',
      });
      writeFileSync(filePath('PurgeRun'), 'abc');
      writeFileSync(`${partialPath('PurgeRun')}.transcoded.mp4`, 'abc');
      writeFileSync(`${filePath('PurgeExp')}.poster.jpg`, 'abc');
      writeFileSync(`${filePath('PurgeLiv')}.transcoded.mp4`, 'abc');
      writeFileSync(`${partialPath('PurgeLiv')}.poster.jpg`, 'abc');
      writeFileSync(`${filePath('Orphan03')}.transcoded.mp4`, 'abc');
      writeFileSync(`${partialPath('Orphan04')}.poster.jpg`, 'abc');
      // Disabled files keep their bytes, derived files included, until they expire (#114).
      const disabled = (key: string, expiresAt: number) => {
        seed(env.NUXT_DATABASE_PATH, {
          key,
          kind: 'file',
          fileName: 'clip.mov',
          fileSize: 3,
          mimeType: 'video/quicktime',
          transcodeStatus: 'done',
          disabledAt: now - HOUR_MS,
          expiresAt,
        });
        writeFileSync(filePath(key), 'abc');
        writeFileSync(`${filePath(key)}.poster.jpg`, 'abc');
        writeFileSync(`${filePath(key)}.transcoded.mp4`, 'abc');
      };
      disabled('PurgeDis', now + DAY_MS);
      disabled('PurgeDisX', now - 1000);

      const res = await request('/__test/run-purge', { host: hosts.app, method: 'POST' });

      expect(res.status).toBe(200);
      const result = JSON.parse(res.body);
      expect(result.abandoned).toBe(2);
      expect(result.purged).toBeGreaterThanOrEqual(1);
      expect(row('PurgeExp')!.purged_at).toEqual(expect.any(Number));
      expect(row('PurgeAbn')!.purged_at).toEqual(expect.any(Number));
      expect(row('PurgeNew')!.purged_at).toBeNull();
      expect(row('PurgeNoB')!.purged_at).toEqual(expect.any(Number));
      expect(row('PurgeNoN')!.purged_at).toBeNull();
      expect(existsSync(filePath('PurgeExp'))).toBe(false);
      expect(existsSync(partialPath('PurgeAbn'))).toBe(false);
      expect(existsSync(partialPath('PurgeNew'))).toBe(true);
      expect(existsSync(filePath('PurgeLiv'))).toBe(true);
      expect(existsSync(filePath('Orphan01'))).toBe(false);
      expect(existsSync(partialPath('Orphan02'))).toBe(false);
      expect(existsSync(`${partialPath('PurgeRun')}.transcoded.mp4`)).toBe(true);
      expect(existsSync(`${filePath('PurgeExp')}.poster.jpg`)).toBe(false);
      expect(existsSync(`${filePath('PurgeLiv')}.transcoded.mp4`)).toBe(true);
      expect(existsSync(`${partialPath('PurgeLiv')}.poster.jpg`)).toBe(false);
      expect(existsSync(`${filePath('Orphan03')}.transcoded.mp4`)).toBe(false);
      expect(existsSync(`${partialPath('Orphan04')}.poster.jpg`)).toBe(false);
      expect(row('PurgeDis')!.purged_at).toBeNull();
      for (const suffix of ['', '.poster.jpg', '.transcoded.mp4']) {
        expect(existsSync(`${filePath('PurgeDis')}${suffix}`)).toBe(true);
        expect(existsSync(`${filePath('PurgeDisX')}${suffix}`)).toBe(false);
      }
      expect((await content('PurgeDis')).status).toBe(410);
      expect(row('PurgeDisX')!.purged_at).toEqual(expect.any(Number));
    });
  });
});
