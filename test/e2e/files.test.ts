import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { setup, url } from '@nuxt/test-utils/e2e';
import { describe, expect, it } from 'vitest';
import { testAuthNuxtConfig, testLogin } from '../helpers/auth';
import { testEnv } from '../helpers/env';
import { GPS_LATITUDE, jpeg, jpegWithMetadata, png } from '../helpers/files';
import { hosts } from '../helpers/hosts';
import { request } from '../helpers/request';
import { DAY_MS, seed } from '../helpers/seed';

const ADMIN_SUB = 'files-admin';
const OTHER_ADMIN_SUB = 'files-admin-2';
const MAX_FILE_BYTES = 20 * 1024 * 1024;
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

  function put(key: string, body: Buffer, cookie: string, headers: http.OutgoingHttpHeaders = {}) {
    return request(`/api/files/${key}/content`, {
      host: hosts.app,
      method: 'PUT',
      headers: { 'content-type': 'application/octet-stream', cookie, ...headers },
      body,
    });
  }

  /** Creates a file and sends its bytes. */
  async function upload(cookie: string, bytes: Buffer, name = 'photo.png', extra: Record<string, unknown> = {}) {
    const created = await create({ name, size: bytes.length, ...extra }, cookie);
    expect(created.status).toBe(200);
    const { key } = JSON.parse(created.body) as { key: string };
    return { key, res: await put(key, bytes, cookie) };
  }

  const content = (key: string, method = 'GET', query = '') =>
    request(`/${key}${query}`, { host: hosts.content, method });

  /** Starts a PUT and sends only `first` bytes of the body. The caller ends or aborts it. */
  function startPut(key: string, body: Buffer, first: number, cookie: string) {
    const server = new URL(url('/'));
    let req!: http.ClientRequest;
    const response = new Promise<number>((resolve, reject) => {
      req = http.request(
        {
          hostname: server.hostname,
          port: server.port,
          path: `/api/files/${key}/content`,
          method: 'PUT',
          headers: { host: hosts.app, cookie, 'content-length': body.length },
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

  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  describe('POST /api/files', () => {
    it('needs a session', async () => {
      expect((await create({ name: 'a.png', size: 10 })).status).toBe(401);
    });

    it('refuses users: uploads are admin-only for now', async () => {
      const { cookie, user } = await testLogin('files-user-1');

      const res = await create({ name: 'a.png', size: 10 }, cookie);

      expect(res.status).toBe(403);
      expect(JSON.parse(res.body).message).toBe('File uploads are limited to admins for now.');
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
      expect(body).toEqual({ key: expect.stringMatching(/^[0-9A-Za-z]{7,8}$/), chunkSize: MAX_FILE_BYTES });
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

    it('refuses a declared size over 20 MB with 400', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);

      expect((await create({ name: 'big.png', size: MAX_FILE_BYTES + 1 }, cookie)).status).toBe(400);
    });
  });

  describe('PUT /api/files/:key/content', () => {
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
      });
      expect(row(key)).toMatchObject({ mime_type: 'image/png', file_size: bytes.length });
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
        'content-security-policy': `sandbox; default-src 'none'; frame-ancestors http://${hosts.app}`,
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
      const { key, res: putRes } = await upload(cookie, jpeg(), 'holiday.png');
      expect(JSON.parse(putRes.body).mimeType).toBe('image/jpeg');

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

      const { key, res: putRes } = await upload(cookie, bytes, 'phone.jpg');

      expect(putRes.status).toBe(200);
      const res = await content(key);
      expect(res.status).toBe(200);
      expect(res.raw.length).toBeLessThan(bytes.length);
      expect(res.raw.includes(GPS_LATITUDE)).toBe(false);
      expect(res.raw.includes('TestCam')).toBe(false);
      expect(res.headers['content-length']).toBe(String(res.raw.length));
      expect(JSON.parse(putRes.body).size).toBe(res.raw.length);
      expect(row(key)!.file_size).toBe(res.raw.length);
    });

    it('refuses an image it can’t read with 415 and tombstones the item', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const bytes = jpegWithMetadata().subarray(0, 60);

      const { key, res } = await upload(cookie, bytes, 'broken.jpg');

      expect(res.status).toBe(415);
      expect(JSON.parse(res.body).message).toBe("This image couldn't be read.");
      expect(row(key)!.purged_at).toEqual(expect.any(Number));
      expect(existsSync(filePath(key))).toBe(false);
      expect(existsSync(partialPath(key))).toBe(false);
    });

    it.each([
      ['an SVG', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')],
      ['plain text', Buffer.from('just some text\n')],
    ])('refuses %s with 415 and tombstones the item', async (_, bytes) => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const customKey = `bad-${bytes.length}`;

      const { key, res } = await upload(cookie, bytes, 'image.png', { customKey });

      expect(res.status).toBe(415);
      expect(key).toBe(customKey);
      expect(row(key)!.purged_at).toEqual(expect.any(Number));
      expect(existsSync(filePath(key))).toBe(false);
      expect(existsSync(partialPath(key))).toBe(false);
      expect((await content(key)).status).toBe(410);
      // The key stays used.
      expect((await create({ name: 'again.png', size: 10, customKey }, cookie)).status).toBe(409);
    });

    it('refuses a Content-Length that differs from the declared size with 400', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const bytes = png();
      const created = await create({ name: 'a.png', size: bytes.length }, cookie);
      const { key } = JSON.parse(created.body);

      const res = await put(key, bytes.subarray(0, bytes.length - 1), cookie);

      expect(res.status).toBe(400);
      expect(row(key)!.purged_at).toEqual(expect.any(Number));
    });

    it('answers 404 for someone else’s key and for a second PUT', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const other = await testLogin(OTHER_ADMIN_SUB);
      const bytes = png();
      const created = await create({ name: 'a.png', size: bytes.length }, cookie);
      const { key } = JSON.parse(created.body);

      expect((await put(key, bytes, other.cookie)).status).toBe(404);
      // Untouched: the owner can still upload.
      expect(row(key)!.purged_at).toBeNull();
      expect((await put(key, bytes, cookie)).status).toBe(200);
      expect((await put(key, bytes, cookie)).status).toBe(404);
      expect((await put('nope1234', bytes, cookie)).status).toBe(404);
    });

    it('refuses a second PUT while one is in flight with 409', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const bytes = png();
      const created = await create({ name: 'a.png', size: bytes.length }, cookie);
      const { key } = JSON.parse(created.body);

      const first = startPut(key, bytes, 10, cookie);
      await wait(300);
      const second = await put(key, bytes, cookie);
      first.finish();

      expect(second.status).toBe(409);
      expect(await first.response).toBe(200);
      expect((await content(key)).status).toBe(200);
    });

    it('tombstones the item and deletes the partial file when the request is aborted', async () => {
      const { cookie } = await testLogin(ADMIN_SUB);
      const bytes = png();
      const created = await create({ name: 'a.png', size: bytes.length }, cookie);
      const { key } = JSON.parse(created.body);

      const upload = startPut(key, bytes, 10, cookie);
      upload.response.catch(() => {});
      await wait(300);
      upload.req.destroy();

      for (let i = 0; i < 40 && row(key)!.purged_at === null; i++) await wait(50);
      expect(row(key)!.purged_at).toEqual(expect.any(Number));
      expect(existsSync(partialPath(key))).toBe(false);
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
    it('deletes expired files, abandoned uploads and orphans', async () => {
      const now = Date.now();
      seed(env.NUXT_DATABASE_PATH, {
        key: 'PurgeExp',
        kind: 'file',
        fileName: 'gone.png',
        fileSize: 3,
        mimeType: 'image/png',
        expiresAt: now - 1000,
      });
      seed(env.NUXT_DATABASE_PATH, {
        key: 'PurgeAbn',
        kind: 'file',
        fileName: 'stuck.png',
        fileSize: 3,
        uploadedAt: null,
        createdAt: now - 7 * HOUR_MS,
      });
      seed(env.NUXT_DATABASE_PATH, {
        key: 'PurgeNew',
        kind: 'file',
        fileName: 'arriving.png',
        fileSize: 3,
        uploadedAt: null,
        createdAt: now - HOUR_MS,
      });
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
      writeFileSync(filePath('PurgeLiv'), 'abc');
      // Orphans: no item behind them.
      writeFileSync(filePath('Orphan01'), 'abc');
      writeFileSync(partialPath('Orphan02'), 'abc');

      const res = await request('/__test/run-purge', { host: hosts.app, method: 'POST' });

      expect(res.status).toBe(200);
      const result = JSON.parse(res.body);
      expect(result.abandoned).toBe(1);
      expect(result.purged).toBeGreaterThanOrEqual(1);
      expect(row('PurgeExp')!.purged_at).toEqual(expect.any(Number));
      expect(row('PurgeAbn')!.purged_at).toEqual(expect.any(Number));
      expect(row('PurgeNew')!.purged_at).toBeNull();
      expect(existsSync(filePath('PurgeExp'))).toBe(false);
      expect(existsSync(partialPath('PurgeAbn'))).toBe(false);
      expect(existsSync(partialPath('PurgeNew'))).toBe(true);
      expect(existsSync(filePath('PurgeLiv'))).toBe(true);
      expect(existsSync(filePath('Orphan01'))).toBe(false);
      expect(existsSync(partialPath('Orphan02'))).toBe(false);
    });
  });
});
