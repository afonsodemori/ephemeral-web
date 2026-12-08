import Database from 'better-sqlite3';
import { setup } from '@nuxt/test-utils/e2e';
import { beforeAll, describe, expect, it } from 'vitest';
import { testAuthNuxtConfig, testLogin } from '../helpers/auth';
import { testEnv } from '../helpers/env';
import { hosts } from '../helpers/hosts';
import { request } from '../helpers/request';

// Password-protected links and pastes (#59): create, short-host redirect, view, unlock.

const PASSWORD = 'abcdef-ghijkl-mnopqr';
const TARGET = 'https://example.com/secret-target';
const TEXT = 'secret paste text';
/** A paste's signed content URL (#102): `<content-host>/<key>?exp=…&sig=…`. */
const SIGNED_URL = new RegExp(`^http://${hosts.content}/[0-9A-Za-z]+\\?exp=\\d+&sig=[A-Za-z0-9_-]{43}$`);

describe('password-protected items', async () => {
  const env = testEnv();
  await setup({ env, nuxtConfig: testAuthNuxtConfig });

  function withDb<T>(fn: (sqlite: Database.Database) => T): T {
    const sqlite = new Database(env.NUXT_DATABASE_PATH);
    try {
      return fn(sqlite);
    } finally {
      sqlite.close();
    }
  }

  const hashOf = (key: string) =>
    withDb((sqlite) => sqlite.prepare('SELECT password_hash FROM items WHERE key = ?').pluck().get(key)) as
      string | null;

  let cookie = '';
  // Each test gets its own IP, so the unlock rate limit of one test never affects another.
  let ipCounter = 0;
  const nextIp = () => `203.0.113.${++ipCounter}`;

  function post(path: string, body: unknown, headers: Record<string, string> = {}) {
    return request(path, {
      host: hosts.app,
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
  }

  async function create(kind: 'link' | 'paste', password?: string) {
    const body = kind === 'link' ? { url: TARGET, password } : { content: TEXT, password };
    const res = await post(`/api/${kind}s`, body, { cookie });
    expect(res.status).toBe(200);
    return JSON.parse(res.body) as { key: string; protected: boolean };
  }

  const unlock = (key: string, password: unknown, ip = nextIp()) =>
    post(`/api/items/${key}/unlock`, { password }, { 'x-real-ip': ip });

  /** Another signed-in user, for the owner checks (#100). */
  let otherCookie = '';

  // Here, not in a nested describe: the test context is cleared after each test.
  beforeAll(async () => {
    ({ cookie } = await testLogin('59000000000000000001'));
    ({ cookie: otherCookie } = await testLogin('59000000000000000002'));
  });

  describe('create', () => {
    it.each(['link', 'paste'] as const)('stores only a scrypt hash for a protected %s', async (kind) => {
      const created = await create(kind, PASSWORD);

      expect(created.protected).toBe(true);
      const hash = hashOf(created.key);
      expect(hash).toMatch(/^\$scrypt\$/);
      expect(hash).not.toContain(PASSWORD);
    });

    it.each(['link', 'paste'] as const)('stores no hash for an unprotected %s', async (kind) => {
      const created = await create(kind);

      expect(created.protected).toBe(false);
      expect(hashOf(created.key)).toBeNull();
    });

    it('trims the password, at create and at unlock', async () => {
      const { key } = await create('paste', `  ${PASSWORD}  `);

      const res = await unlock(key, ` ${PASSWORD}\n`);

      expect(res.status).toBe(200);
    });

    it('refuses a blank password and inserts nothing', async () => {
      const before = withDb((sqlite) => sqlite.prepare('SELECT COUNT(*) FROM items').pluck().get());

      const res = await post('/api/pastes', { content: TEXT, password: '   ' }, { cookie });

      expect(res.status).toBe(400);
      expect(withDb((sqlite) => sqlite.prepare('SELECT COUNT(*) FROM items').pluck().get())).toBe(before);
    });

    it('lists protected items with the flag and never the hash', async () => {
      const { key } = await create('link', PASSWORD);

      const res = await request('/api/items', { host: hosts.app, headers: { cookie } });

      expect(res.status).toBe(200);
      expect(res.body).not.toContain('$scrypt$');
      expect(res.body).not.toContain('passwordHash');
      const items = JSON.parse(res.body) as { key: string; protected: boolean }[];
      expect(items.find((item) => item.key === key)?.protected).toBe(true);
      expect(items.every((item) => typeof item.protected === 'boolean')).toBe(true);
    });
  });

  describe('short host', () => {
    it('sends a protected link to the view page, not the target', async () => {
      const { key } = await create('link', PASSWORD);

      const res = await request(`/${key}`, { host: hosts.short });

      expect(res.status).toBe(302);
      expect(res.headers.location).toBe(`http://${hosts.app}/view/${key}`);
      expect(res.body).not.toContain('secret-target');
    });

    it('still sends an unprotected link to its target', async () => {
      const { key } = await create('link');

      const res = await request(`/${key}`, { host: hosts.short });

      expect(res.status).toBe(302);
      expect(res.headers.location).toBe(TARGET);
    });

    it('sends a protected paste to the view page', async () => {
      const { key } = await create('paste', PASSWORD);

      const res = await request(`/${key}`, { host: hosts.short });

      expect(res.status).toBe(302);
      expect(res.headers.location).toBe(`http://${hosts.app}/view/${key}`);
    });
  });

  describe('GET /api/items/:key', () => {
    it('returns a protected paste without its content', async () => {
      const { key } = await create('paste', PASSWORD);

      const res = await request(`/api/items/${key}`, { host: hosts.app });

      expect(res.status).toBe(200);
      expect(JSON.parse(res.body)).toEqual({
        key,
        kind: 'paste',
        protected: true,
        createdAt: expect.any(String),
        expiresAt: expect.any(String),
        owned: false,
      });
      expect(res.body).not.toContain(TEXT);
    });

    it('returns a protected link without its target', async () => {
      const { key } = await create('link', PASSWORD);

      const res = await request(`/api/items/${key}`, { host: hosts.app });

      expect(res.status).toBe(200);
      const body = JSON.parse(res.body);
      expect(body).toMatchObject({ key, kind: 'link', protected: true });
      expect(body).not.toHaveProperty('targetUrl');
      expect(res.body).not.toContain('secret-target');
    });

    it('answers 410 for an expired protected item', async () => {
      const { key } = await create('paste', PASSWORD);
      withDb((sqlite) => sqlite.prepare('UPDATE items SET expires_at = ? WHERE key = ?').run(Date.now() - 1000, key));

      const res = await request(`/api/items/${key}`, { host: hosts.app });

      expect(res.status).toBe(410);
    });
  });

  // #100: the owner is never asked for the password, and sees their own unprotected link.
  describe('GET /api/items/:key for the owner', () => {
    const view = (key: string, withCookie?: string) =>
      request(`/api/items/${key}`, { host: hosts.app, headers: withCookie ? { cookie: withCookie } : {} });

    it('returns a protected paste with its text to its owner, and says so', async () => {
      const { key } = await create('paste', PASSWORD);

      const res = await view(key, cookie);

      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(JSON.parse(res.body)).toEqual({
        key,
        kind: 'paste',
        protected: true,
        owned: true,
        unlocked: {
          kind: 'paste',
          content: TEXT,
          markdown: false,
          contentUrl: expect.stringMatching(SIGNED_URL),
          contentUrlExpiresAt: expect.any(String),
        },
        createdAt: expect.any(String),
        expiresAt: expect.any(String),
      });
    });

    it('returns a protected link with its target to its owner', async () => {
      const { key } = await create('link', PASSWORD);

      const body = JSON.parse((await view(key, cookie)).body);

      expect(body).toMatchObject({ kind: 'link', protected: true, owned: true });
      expect(body.unlocked).toEqual({ kind: 'link', targetUrl: TARGET });
    });

    it('returns a protected item without its content to another user', async () => {
      for (const kind of ['link', 'paste'] as const) {
        const { key } = await create(kind, PASSWORD);

        const res = await view(key, otherCookie);

        expect(res.status, kind).toBe(200);
        const body = JSON.parse(res.body);
        expect(body, kind).toMatchObject({ kind, protected: true, owned: false });
        expect(body, kind).not.toHaveProperty('unlocked');
        expect(res.body, kind).not.toContain(kind === 'link' ? 'secret-target' : TEXT);
      }
    });

    it('returns an unprotected link to its owner only', async () => {
      const { key } = await create('link');

      const own = await view(key, cookie);
      expect(own.status).toBe(200);
      expect(JSON.parse(own.body)).toEqual({
        key,
        kind: 'link',
        protected: false,
        owned: true,
        targetUrl: TARGET,
        createdAt: expect.any(String),
        expiresAt: expect.any(String),
      });

      for (const res of [await view(key, otherCookie), await view(key)]) {
        expect(res.status).toBe(404);
        expect(res.body).not.toContain('secret-target');
      }
    });

    it('says whether an unprotected paste is owned', async () => {
      const { key } = await create('paste');

      expect(JSON.parse((await view(key, cookie)).body)).toMatchObject({ content: TEXT, owned: true });
      expect(JSON.parse((await view(key, otherCookie)).body)).toMatchObject({ content: TEXT, owned: false });
      expect(JSON.parse((await view(key)).body)).toMatchObject({ content: TEXT, owned: false });
    });

    it('answers 410 to the owner of an expired protected item', async () => {
      const { key } = await create('paste', PASSWORD);
      withDb((sqlite) => sqlite.prepare('UPDATE items SET expires_at = ? WHERE key = ?').run(Date.now() - 1000, key));

      const res = await view(key, cookie);

      expect(res.status).toBe(410);
      expect(res.body).not.toContain(TEXT);
    });

    it('treats a banned owner as anyone else', async () => {
      const { cookie: bannedCookie, user } = await testLogin('59000000000000000003');
      const res = await post('/api/pastes', { content: TEXT, password: PASSWORD }, { cookie: bannedCookie });
      const { key } = JSON.parse(res.body) as { key: string };
      withDb((sqlite) => sqlite.prepare('UPDATE users SET banned_at = ? WHERE id = ?').run(Date.now(), user.id));

      const banned = await view(key, bannedCookie);

      expect(banned.status).toBe(200);
      expect(JSON.parse(banned.body)).toMatchObject({ protected: true, owned: false });
      expect(banned.body).not.toContain(TEXT);
    });
  });

  describe('POST /api/items/:key/unlock', () => {
    it('returns the paste for the right password', async () => {
      const { key } = await create('paste', PASSWORD);

      const res = await unlock(key, PASSWORD);

      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(JSON.parse(res.body)).toEqual({
        kind: 'paste',
        content: TEXT,
        markdown: false,
        contentUrl: expect.stringMatching(SIGNED_URL),
        contentUrlExpiresAt: expect.any(String),
      });
    });

    it('returns the target for the right password', async () => {
      const { key } = await create('link', PASSWORD);

      const res = await unlock(key, PASSWORD);

      expect(res.status).toBe(200);
      expect(JSON.parse(res.body)).toEqual({ kind: 'link', targetUrl: TARGET });
    });

    it('answers 403 for a wrong password', async () => {
      const { key } = await create('paste', PASSWORD);

      const res = await unlock(key, 'wrong-password');

      expect(res.status).toBe(403);
      expect(JSON.parse(res.body)).toMatchObject({ message: 'Wrong password.', data: { code: 'wrong_password' } });
      expect(res.body).not.toContain(TEXT);
    });

    it('answers 400 for a blank password', async () => {
      const { key } = await create('paste', PASSWORD);

      const res = await unlock(key, '  ');

      expect(res.status).toBe(400);
    });

    it('answers 404 for an unprotected item and for an unknown key', async () => {
      const { key } = await create('paste');

      expect((await unlock(key, PASSWORD)).status).toBe(404);
      expect((await unlock('Unknown59', PASSWORD)).status).toBe(404);
    });

    it('answers 410 for an expired item, even with the right password', async () => {
      const { key } = await create('link', PASSWORD);
      withDb((sqlite) => sqlite.prepare('UPDATE items SET expires_at = ? WHERE key = ?').run(Date.now() - 1000, key));

      const res = await unlock(key, PASSWORD);

      expect(res.status).toBe(410);
      expect(res.body).not.toContain('secret-target');
    });

    it('allows 10 attempts per IP and key in 15 minutes, then 429', async () => {
      const { key } = await create('paste', PASSWORD);
      const ip = nextIp();

      for (let i = 0; i < 10; i++) expect((await unlock(key, 'wrong', ip)).status).toBe(403);
      const limited = await unlock(key, PASSWORD, ip);

      expect(limited.status).toBe(429);
      expect(JSON.parse(limited.body)).toMatchObject({
        message: 'Too many attempts. Try again later.',
        data: { code: 'too_many_attempts' },
      });
      expect(limited.body).not.toContain(TEXT);
      // Another IP still gets through.
      expect((await unlock(key, PASSWORD)).status).toBe(200);
    });

    // #102: a protected paste is on the content host too, but only through its signed URL.
    it('serves a protected paste on the content host only with its signed URL, uncached', async () => {
      const { key } = await create('paste', PASSWORD);
      const content = (path: string) => request(path, { host: hosts.content });

      for (const query of ['', '?raw', '?download', '?exp=9999999999&sig=' + 'A'.repeat(43)]) {
        const denied = await content(`/${key}${query}`);
        expect(denied.status, query).toBe(403);
        expect(denied.body).not.toContain(TEXT);
      }

      const { contentUrl } = JSON.parse((await unlock(key, PASSWORD)).body) as { contentUrl: string };
      const path = new URL(contentUrl).pathname + new URL(contentUrl).search;

      const res = await content(path);
      expect(res.status).toBe(200);
      expect(res.body).toBe(TEXT);
      expect(res.headers['content-type']).toBe('text/plain; charset=utf-8');
      expect(res.headers['cache-control']).toBe('private, no-store');

      const download = await content(`${path}&download`);
      expect(download.status).toBe(200);
      expect(download.headers['content-disposition']).toBe(
        `attachment; filename="${key}.txt"; filename*=UTF-8''${key}.txt`,
      );
    });

    it('is not served on the short host', async () => {
      const { key } = await create('paste', PASSWORD);

      const res = await request(`/api/items/${key}/unlock`, {
        host: hosts.short,
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ password: PASSWORD }),
      });

      expect(res.status).toBe(404);
      expect(res.body).not.toContain(TEXT);
    });
  });

  describe('/view/:key', () => {
    it('shows the prompt and never the content of a protected paste', async () => {
      const { key } = await create('paste', PASSWORD);

      const res = await request(`/view/${key}`, { host: hosts.app });

      expect(res.status).toBe(200);
      expect(res.body).toContain('This paste is password protected');
      expect(res.body).not.toContain(TEXT);
    });

    // #110: nothing to report before the content is shown.
    it('offers neither Report nor Delete on the prompt', async () => {
      const { key } = await create('paste', PASSWORD);

      for (const headers of [{}, { cookie: otherCookie }]) {
        const res = await request(`/view/${key}`, { host: hosts.app, headers });

        expect(res.body).toContain('This paste is password protected');
        expect(res.body).not.toContain('/report?key=');
        expect(res.body).not.toContain('Report</span>');
        expect(res.body).not.toContain('Delete</span>');
        expect(res.headers['cache-control']).not.toBe('private, no-store');
      }
    });

    it('shows its owner a protected paste without the prompt, with Delete and no Report (#100)', async () => {
      const { key } = await create('paste', PASSWORD);
      withDb((sqlite) => sqlite.prepare('UPDATE items SET content = ? WHERE key = ?').run('<b>owned</b>', key));

      const res = await request(`/view/${key}`, { host: hosts.app, headers: { cookie } });

      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toBe('private, no-store');
      expect(res.body).not.toContain('password protected');
      expect(res.body).toContain('&lt;b&gt;owned&lt;/b&gt;');
      expect(res.body).not.toContain('<b>owned</b>');
      expect(res.body).toContain('Delete</span>');
      expect(res.body).not.toContain('/report?key=');
      // #102: Raw and Download use the signed URL; a bearer token is never offered to copy.
      const signed = new RegExp(
        `href="http://${hosts.content}/${key}\\?exp=\\d+&amp;sig=[A-Za-z0-9_-]{43}(&amp;download)?"`,
        'g',
      );
      expect(res.body.match(signed)?.length).toBe(2);
      expect(res.body).not.toContain(`href="http://${hosts.content}/${key}"`);
      expect(res.body).not.toContain('aria-label="More copy options"');
    });

    it.each([false, true])(
      'shows its owner a link (protected: %s) with Open, never a redirect',
      async (isProtected) => {
        const { key } = await create('link', isProtected ? PASSWORD : undefined);

        const res = await request(`/view/${key}`, { host: hosts.app, headers: { cookie } });

        expect(res.status).toBe(200);
        expect(res.headers['cache-control']).toBe('private, no-store');
        expect(res.body).toContain('<title>Link · Ephemeral</title>');
        expect(res.body).not.toContain('password protected');
        expect(res.body).not.toContain('Redirecting');
        const open = res.body.match(new RegExp(`<a[^>]*href="${TARGET}"[^>]*>`))?.[0] ?? '';
        expect(open).toContain('target="_blank"');
        expect(open).toContain('rel="noopener noreferrer"');
        expect(res.body).toContain('Copy link');
        expect(res.body).toContain('Delete</span>');
        expect(res.body).not.toContain('/report?key=');
      },
    );

    it('shows the prompt and never the target of a protected link', async () => {
      const { key } = await create('link', PASSWORD);

      const res = await request(`/view/${key}`, { host: hosts.app });

      expect(res.status).toBe(200);
      expect(res.body).toContain('This link is password protected');
      expect(res.body).toContain('<title>Link · Ephemeral</title>');
      expect(res.body).not.toContain('secret-target');
    });
  });
});
