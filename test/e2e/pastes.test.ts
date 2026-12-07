import Database from 'better-sqlite3';
import { setup } from '@nuxt/test-utils/e2e';
import { describe, expect, it } from 'vitest';
import { testAuthNuxtConfig, testLogin } from '../helpers/auth';
import { testEnv } from '../helpers/env';
import { hosts } from '../helpers/hosts';
import { request } from '../helpers/request';

const DAY_MS = 24 * 60 * 60 * 1000;
const PASTE_MAX_BYTES = 100 * 1024;
const ADMIN_SUB = '110248495921238986420';

describe('POST /api/pastes', async () => {
  const env = { ...testEnv(), NUXT_ADMIN_USERS: `google:${ADMIN_SUB}` };
  await setup({ env, nuxtConfig: testAuthNuxtConfig });

  function withDb<T>(fn: (sqlite: Database.Database) => T): T {
    const sqlite = new Database(env.NUXT_DATABASE_PATH);
    try {
      return fn(sqlite);
    } finally {
      sqlite.close();
    }
  }

  function post(path: string, body: unknown, cookie?: string, host: string = hosts.app) {
    return request(path, {
      host,
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
      body: JSON.stringify(body),
    });
  }

  const createPaste = (content: unknown, cookie?: string, host?: string) =>
    post('/api/pastes', { content }, cookie, host);

  function expiresAtOf(key: string): number | null {
    return withDb(
      (sqlite) => sqlite.prepare('SELECT expires_at FROM items WHERE key = ?').pluck().get(key) as number | null,
    );
  }

  function countItems(userId: number): number {
    return withDb(
      (sqlite) => sqlite.prepare('SELECT COUNT(*) FROM items WHERE created_by = ?').pluck().get(userId) as number,
    );
  }

  /** Inserts `n` link rows created just now, as if the user had created them. */
  function seedLinks(userId: number, n: number) {
    withDb((sqlite) => {
      const insert = sqlite.prepare(
        "INSERT INTO items (key, kind, target_url, created_by, created_at, expires_at) VALUES (?, 'link', 'https://example.com', ?, ?, ?)",
      );
      const now = Date.now();
      for (let i = 0; i < n; i++) insert.run(`p${userId}x${i}`, userId, now, now + 7 * DAY_MS);
    });
  }

  it('rejects a request without a session', async () => {
    const res = await createPaste('hello');

    expect(res.status).toBe(401);
  });

  it('creates a paste that expires in 7 days', async () => {
    const { cookie, user } = await testLogin(1);
    const content = '  line one\n<b>line two</b> € 😀\n';

    const res = await createPaste(content, cookie);

    expect(res.status).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.key).toMatch(/^[0-9A-Za-z]{7,8}$/);
    expect(body.shortUrl).toBe(`http://${hosts.short}/${body.key}`);
    expect(body.viewUrl).toBe(`http://${hosts.app}/view/${body.key}`);

    const row = withDb((sqlite) => sqlite.prepare('SELECT * FROM items WHERE key = ?').get(body.key)) as Record<
      string,
      unknown
    >;
    expect(row).toMatchObject({ kind: 'paste', content, markdown: 0, target_url: null, created_by: user.id });
    expect((row.expires_at as number) - (row.created_at as number)).toBe(7 * DAY_MS);
    expect(body.expiresAt).toBe(new Date(row.expires_at as number).toISOString());
  });

  // #102: the Markdown checkbox.
  it('stores a paste marked as Markdown, which its view returns', async () => {
    const { cookie } = await testLogin(102);

    const res = await post('/api/pastes', { content: '# Title', markdown: true }, cookie);

    expect(res.status).toBe(200);
    const { key } = JSON.parse(res.body);
    expect(withDb((sqlite) => sqlite.prepare('SELECT markdown FROM items WHERE key = ?').pluck().get(key))).toBe(1);
    const view = JSON.parse((await request(`/api/items/${key}`, { host: hosts.app })).body);
    expect(view).toMatchObject({ kind: 'paste', markdown: true, contentUrl: `http://${hosts.content}/${key}` });
  });

  it('rejects a Markdown flag that is not a boolean', async () => {
    const { cookie } = await testLogin(103);

    const res = await post('/api/pastes', { content: '# Title', markdown: 'yes' }, cookie);

    expect(res.status).toBe(400);
  });

  it('creates a paste that expires at the chosen custom time', async () => {
    const { cookie } = await testLogin(20);
    const expiresAt = new Date(Date.now() + 2 * DAY_MS);

    const res = await post(
      '/api/pastes',
      { content: 'x', expiry: 'custom', expiresAt: expiresAt.toISOString() },
      cookie,
    );

    expect(res.status).toBe(200);
    expect(expiresAtOf(JSON.parse(res.body).key)).toBe(expiresAt.getTime());
  });

  it('refuses a user a paste that never expires', async () => {
    const { cookie, user } = await testLogin(21);

    const res = await post('/api/pastes', { content: 'x', expiry: 'never' }, cookie);

    expect(res.status).toBe(400);
    expect(countItems(user.id)).toBe(0);
  });

  it('lets an admin create a paste that never expires', async () => {
    const { cookie } = await testLogin(ADMIN_SUB);

    const res = await post('/api/pastes', { content: 'x', expiry: 'never' }, cookie);

    expect(res.status).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.expiresAt).toBeNull();
    expect(expiresAtOf(body.key)).toBeNull();
    const view = await request(`/api/items/${body.key}`, { host: hosts.app });
    expect(JSON.parse(view.body)).toMatchObject({ content: 'x', expiresAt: null });
  });

  it('accepts exactly 100 KB of multi-byte text', async () => {
    const { cookie } = await testLogin(2);

    const res = await createPaste('€'.repeat(34_133) + 'a', cookie);

    expect(res.status).toBe(200);
  });

  it.each([
    ['empty text', ''],
    ['whitespace only', '  \n '],
    ['a non-string', 42],
    ['100 KB + 1 byte of ASCII', 'a'.repeat(PASTE_MAX_BYTES + 1)],
    ['multi-byte text over 100 KB but under 100 K characters', 'é'.repeat(51_201)],
  ])('rejects %s with 400', async (_, content) => {
    const { cookie, user } = await testLogin(3);

    const res = await createPaste(content, cookie);

    expect(res.status).toBe(400);
    expect(countItems(user.id)).toBe(0);
  });

  it('rejects a body over 1 MiB with 413 before parsing it', async () => {
    const { cookie, user } = await testLogin(4);

    const res = await createPaste('a'.repeat(1024 * 1024 + 1), cookie);

    expect(res.status).toBe(413);
    expect(countItems(user.id)).toBe(0);
  });

  it('rejects a chunked body without Content-Length with 411', async () => {
    const { cookie, user } = await testLogin(5);

    const res = await request('/api/pastes', {
      host: hosts.app,
      method: 'POST',
      headers: { 'content-type': 'application/json', 'transfer-encoding': 'chunked', cookie },
      body: JSON.stringify({ content: 'hello' }),
    });

    expect(res.status).toBe(411);
    expect(countItems(user.id)).toBe(0);
  });

  it('shares the quota with links: 100 links block a paste', async () => {
    const { cookie, user } = await testLogin(6);
    seedLinks(user.id, 100);

    const res = await createPaste('hello', cookie);

    expect(res.status).toBe(429);
    expect(countItems(user.id)).toBe(100);
  });

  it('shares the quota with links: a paste counts against links', async () => {
    const { cookie, user } = await testLogin(7);
    seedLinks(user.id, 99);

    expect((await createPaste('hello', cookie)).status).toBe(200);
    const res = await post('/api/links', { url: 'https://example.com' }, cookie);

    expect(res.status).toBe(429);
    expect(countItems(user.id)).toBe(100);
  });

  it('creates a paste under the chosen key, which goes to its view page', async () => {
    const { cookie } = await testLogin(40);

    const res = await post('/api/pastes', { content: 'hello', customKey: 'my-paste' }, cookie);

    expect(res.status).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.key).toBe('my-paste');
    expect(body.viewUrl).toBe(`http://${hosts.app}/view/my-paste`);
    const redirect = await request('/my-paste', { host: hosts.short });
    expect(redirect.status).toBe(302);
    expect(redirect.headers.location).toBe(`http://${hosts.app}/view/my-paste`);
  });

  it('shares the key namespace with links: 409 for a key a link holds', async () => {
    const { cookie, user } = await testLogin(41);
    expect((await post('/api/links', { url: 'https://example.com', customKey: 'shared-key' }, cookie)).status).toBe(
      200,
    );

    const res = await post('/api/pastes', { content: 'hello', customKey: 'shared-key' }, cookie);

    expect(res.status).toBe(409);
    expect(countItems(user.id)).toBe(1);
  });

  it('refuses a user a key under 6 characters', async () => {
    const { cookie, user } = await testLogin(42);

    const res = await post('/api/pastes', { content: 'hello', customKey: 'abc' }, cookie);

    expect(res.status).toBe(400);
    expect(countItems(user.id)).toBe(0);
  });

  it('does not exist on the short host', async () => {
    const { cookie } = await testLogin(8);

    const res = await createPaste('hello', cookie, hosts.short);

    expect(res.status).toBe(404);
  });
});
