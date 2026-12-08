import Database from 'better-sqlite3';
import { setup } from '@nuxt/test-utils/e2e';
import { describe, expect, it } from 'vitest';
import { testAuthNuxtConfig, testLogin } from '../helpers/auth';
import { testEnv } from '../helpers/env';
import { hosts } from '../helpers/hosts';
import { request } from '../helpers/request';

// Google account IDs are long digit strings: this one is beyond Number.MAX_SAFE_INTEGER.
const ADMIN_SUB = '110248495921238986420';
/** A second admin for the expiry tests, so the quota test's item count stays exact. */
const EXPIRY_ADMIN_SUB = '110248495921238986421';
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

describe('POST /api/links', async () => {
  const env = { ...testEnv(), NUXT_ADMIN_USERS: `google:${ADMIN_SUB},google:${EXPIRY_ADMIN_SUB}` };
  await setup({ env, nuxtConfig: testAuthNuxtConfig });

  function withDb<T>(fn: (sqlite: Database.Database) => T): T {
    const sqlite = new Database(env.NUXT_DATABASE_PATH);
    try {
      return fn(sqlite);
    } finally {
      sqlite.close();
    }
  }

  function createLink(url: unknown, cookie?: string, host: string = hosts.app, extra: object = {}) {
    return request('/api/links', {
      host,
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
      body: JSON.stringify({ url, ...extra }),
    });
  }

  const createWithExpiry = (cookie: string, expiry: object) =>
    createLink('https://example.com', cookie, hosts.app, expiry);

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

  /** Inserts `n` link rows created just now, as if the user had used up their quota. */
  function seedItems(userId: number, n: number) {
    withDb((sqlite) => {
      const insert = sqlite.prepare(
        "INSERT INTO items (key, kind, target_url, created_by, created_at, expires_at) VALUES (?, 'link', 'https://example.com', ?, ?, ?)",
      );
      const now = Date.now();
      for (let i = 0; i < n; i++) insert.run(`s${userId}x${i}`, userId, now, now + 7 * DAY_MS);
    });
  }

  it('rejects a request without a session', async () => {
    const res = await createLink('https://example.com');

    expect(res.status).toBe(401);
  });

  it('creates a link that expires in 7 days', async () => {
    const { cookie, user } = await testLogin(1);

    const res = await createLink('https://example.com/some/path', cookie);

    expect(res.status).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.key).toMatch(/^[0-9A-Za-z]{7,8}$/);
    expect(body.shortUrl).toBe(`http://${hosts.short}/${body.key}`);

    const row = withDb((sqlite) => sqlite.prepare('SELECT * FROM items WHERE key = ?').get(body.key)) as Record<
      string,
      unknown
    >;
    expect(row).toMatchObject({ kind: 'link', target_url: 'https://example.com/some/path', created_by: user.id });
    expect((row.expires_at as number) - (row.created_at as number)).toBe(7 * DAY_MS);
    expect(body.expiresAt).toBe(new Date(row.expires_at as number).toISOString());
  });

  it('creates a link that expires at the chosen preset', async () => {
    const { cookie } = await testLogin(10);
    const before = Date.now();

    const res = await createWithExpiry(cookie, { expiry: '1h' });

    expect(res.status).toBe(200);
    const body = JSON.parse(res.body);
    const expiresAt = expiresAtOf(body.key)!;
    expect(expiresAt).toBeGreaterThanOrEqual(before + HOUR_MS);
    expect(expiresAt).toBeLessThanOrEqual(Date.now() + HOUR_MS);
  });

  it.each([
    ['never', { expiry: 'never' }, 'Permanent content is not allowed.', { code: 'expiry_never_not_allowed' }],
    [
      'an admin-only preset',
      { expiry: '1mo' },
      'Content can expire in at most 7 days.',
      { code: 'expiry_too_long', params: { maxMs: 7 * DAY_MS } },
    ],
    [
      'a custom time past 7 days',
      { expiry: 'custom', expiresAt: new Date(Date.now() + 8 * DAY_MS).toISOString() },
      'Choose a time between 30 minutes and 7 days from now.',
      { code: 'expiry_out_of_range', params: { minMs: 30 * 60 * 1000, maxMs: 7 * DAY_MS } },
    ],
  ])('refuses a user %s with 400, an English message and a code', async (_, expiry, message, data) => {
    const { cookie, user } = await testLogin(11);

    const res = await createWithExpiry(cookie, expiry);

    expect(res.status).toBe(400);
    expect(JSON.parse(res.body)).toMatchObject({ message, data });
    expect(JSON.parse(res.body).data).toEqual(data);
    expect(countItems(user.id)).toBe(0);
  });

  it('lets an admin create a link that never expires', async () => {
    const { cookie } = await testLogin(EXPIRY_ADMIN_SUB);

    const res = await createWithExpiry(cookie, { expiry: 'never' });

    expect(res.status).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.expiresAt).toBeNull();
    expect(expiresAtOf(body.key)).toBeNull();

    const list = JSON.parse((await request('/api/items', { host: hosts.app, headers: { cookie } })).body);
    expect(list.find((item: { key: string }) => item.key === body.key)).toMatchObject({ expiresAt: null });
    expect((await request(`/${body.key}`, { host: hosts.short })).status).toBe(302);
  });

  it('lets an admin pick a custom time months ahead', async () => {
    const { cookie } = await testLogin(EXPIRY_ADMIN_SUB);
    const expiresAt = new Date(Date.now() + 300 * DAY_MS);

    const res = await createWithExpiry(cookie, { expiry: 'custom', expiresAt: expiresAt.toISOString() });

    expect(res.status).toBe(200);
    expect(expiresAtOf(JSON.parse(res.body).key)).toBe(expiresAt.getTime());
  });

  describe('custom key', () => {
    const createWithKey = (cookie: string, customKey: unknown) =>
      createLink('https://example.com/custom', cookie, hosts.app, { customKey });

    it('creates a link under the chosen key, which redirects', async () => {
      const { cookie } = await testLogin(30);

      const res = await createWithKey(cookie, ' my-talk ');

      expect(res.status).toBe(200);
      const body = JSON.parse(res.body);
      expect(body.key).toBe('my-talk');
      expect(body.shortUrl).toBe(`http://${hosts.short}/my-talk`);
      const redirect = await request('/my-talk', { host: hosts.short });
      expect(redirect.status).toBe(302);
      expect(redirect.headers.location).toBe('https://example.com/custom');
    });

    // A key of the wrong shape fails the schema: h3's own 400 lists the zod issues, whose messages
    // are keys (#106). One too short for the role fails the server's check, with its English message.
    it.each([
      ['5 chars', 'abcde', 'At least 6 characters.'],
      ['empty', '', 'errors.custom_key_required'],
      ['a dot', 'abc.def', 'errors.custom_key_chars'],
      ['33 chars', 'a'.repeat(33), 'errors.custom_key_chars'],
    ])('refuses a user %s with 400', async (_, customKey, message) => {
      const { cookie, user } = await testLogin(31);

      const res = await createWithKey(cookie, customKey);

      expect(res.status).toBe(400);
      expect(res.body).toContain(message);
      expect(countItems(user.id)).toBe(0);
    });

    // #106: the server's own check (a valid shape, too short for a user) answers with its code.
    it('gives a too-short key its code and the minimum', async () => {
      const { cookie } = await testLogin(31);

      const res = await createWithKey(cookie, 'abcde');

      expect(JSON.parse(res.body)).toMatchObject({
        message: 'At least 6 characters.',
        data: { code: 'custom_key_too_short', params: { min: 6 } },
      });
    });

    // #112: an admin's minimum is 1, so an empty key once read "At least 1 characters." It has its own message.
    it('asks an admin for the key when it is empty, and says only that', async () => {
      const { cookie } = await testLogin(EXPIRY_ADMIN_SUB);

      const res = await createWithKey(cookie, '');

      expect(res.status).toBe(400);
      expect(res.body).toContain('errors.custom_key_required');
      expect(res.body).not.toContain('errors.custom_key_chars');
    });

    it('lets an admin choose a 1-char key', async () => {
      const { cookie } = await testLogin(EXPIRY_ADMIN_SUB);

      const res = await createWithKey(cookie, 'Q');

      expect(res.status).toBe(200);
      expect(JSON.parse(res.body).key).toBe('Q');
    });

    it.each([
      ['live', 'taken-live', null],
      ['tombstoned', 'taken-gone', Date.now()],
    ])('answers 409 for a %s key and inserts nothing', async (_, key, purgedAt) => {
      withDb((sqlite) =>
        sqlite
          .prepare(
            "INSERT INTO items (key, kind, target_url, created_at, expires_at, purged_at) VALUES (?, 'link', ?, ?, ?, ?)",
          )
          .run(key, purgedAt ? null : 'https://example.com', Date.now(), Date.now() + DAY_MS, purgedAt),
      );
      const { cookie, user } = await testLogin(32);

      const res = await createWithKey(cookie, key);

      expect(res.status).toBe(409);
      expect(JSON.parse(res.body)).toMatchObject({
        message: 'This short URL is already taken. Try another one.',
        data: { code: 'custom_key_taken' },
      });
      expect(countItems(user.id)).toBe(0);
    });
  });

  it.each([
    ['a javascript: URL', 'javascript:alert(1)'],
    ['our own short host', `http://${hosts.short}/abc1234`],
    ['a non-string', 42],
  ])('rejects %s with 400', async (_, url) => {
    const { cookie, user } = await testLogin(2);

    const res = await createLink(url, cookie);

    expect(res.status).toBe(400);
    expect(countItems(user.id)).toBe(0);
  });

  // #115: the body is capped before parsing, like every other JSON endpoint.
  it('rejects a body over 16 KiB with 413 before parsing it', async () => {
    const { cookie, user } = await testLogin(6);

    const res = await createLink(`https://example.com/${'a'.repeat(16 * 1024)}`, cookie);

    expect(res.status).toBe(413);
    expect(JSON.parse(res.body).data).toEqual({ code: 'body_too_large' });
    expect(countItems(user.id)).toBe(0);
  });

  it('rejects a chunked body without Content-Length with 411', async () => {
    const { cookie, user } = await testLogin(6);

    const res = await request('/api/links', {
      host: hosts.app,
      method: 'POST',
      headers: { 'content-type': 'application/json', 'transfer-encoding': 'chunked', cookie },
      body: JSON.stringify({ url: 'https://example.com' }),
    });

    expect(res.status).toBe(411);
    expect(JSON.parse(res.body).data).toEqual({ code: 'content_length_required' });
    expect(countItems(user.id)).toBe(0);
  });

  it('still accepts a URL of 2048 characters', async () => {
    const { cookie, user } = await testLogin(7);
    const url = 'https://example.com/' + 'a'.repeat(2048 - 'https://example.com/'.length);

    const res = await createLink(url, cookie);

    expect(res.status).toBe(200);
    expect(countItems(user.id)).toBe(1);
  });

  it('answers 429 once the quota is used up', async () => {
    const { cookie, user } = await testLogin(3);
    seedItems(user.id, 100);

    const res = await createLink('https://example.com', cookie);

    expect(res.status).toBe(429);
    expect(JSON.parse(res.body)).toMatchObject({
      message: 'Quota reached: at most 100 items per 24 hours.',
      data: { code: 'quota_reached', params: { limit: 100, windowMs: DAY_MS } },
    });
    expect(countItems(user.id)).toBe(100);
  });

  it('lets an admin create past the quota', async () => {
    const { cookie, user } = await testLogin(ADMIN_SUB);
    seedItems(user.id, 100);

    const res = await createLink('https://example.com', cookie);

    expect(res.status).toBe(200);
    expect(countItems(user.id)).toBe(101);
  });

  it('rejects a banned user', async () => {
    const { cookie, user } = await testLogin(4);
    withDb((sqlite) => sqlite.prepare('UPDATE users SET banned_at = ? WHERE id = ?').run(Date.now(), user.id));

    const res = await createLink('https://example.com', cookie);

    expect(res.status).toBe(403);
    expect(JSON.parse(res.body).data).toEqual({ code: 'account_banned' });
  });

  it('does not exist on the short host', async () => {
    const { cookie } = await testLogin(5);

    const res = await createLink('https://example.com', cookie, hosts.short);

    expect(res.status).toBe(404);
  });
});
