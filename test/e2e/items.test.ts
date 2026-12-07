import Database from 'better-sqlite3';
import { setup } from '@nuxt/test-utils/e2e';
import { describe, expect, it } from 'vitest';
import { testAuthNuxtConfig, testLogin } from '../helpers/auth';
import { testEnv } from '../helpers/env';
import { hosts } from '../helpers/hosts';
import { request } from '../helpers/request';
import { seed as seedItem, type Seed } from '../helpers/seed';

const ADMIN_SUB = '110248495921238986420';

describe('dashboard items API', async () => {
  const env = { ...testEnv(), NUXT_ADMIN_USERS: `google:${ADMIN_SUB}` };
  await setup({ env, nuxtConfig: testAuthNuxtConfig });

  const seed = (item: Seed) => seedItem(env.NUXT_DATABASE_PATH, item);

  function row(key: string) {
    const sqlite = new Database(env.NUXT_DATABASE_PATH);
    try {
      return sqlite.prepare('SELECT * FROM items WHERE key = ?').get(key) as Record<string, unknown>;
    } finally {
      sqlite.close();
    }
  }

  const list = (cookie?: string) => request('/api/items', { host: hosts.app, headers: cookie ? { cookie } : {} });

  const remove = (key: string, cookie?: string) =>
    request(`/api/items/${key}`, { host: hosts.app, method: 'DELETE', headers: cookie ? { cookie } : {} });

  it('answers 401 without a session', async () => {
    seed({ key: 'NoAuth1' });

    expect((await list()).status).toBe(401);
    expect((await remove('NoAuth1')).status).toBe(401);
    expect(row('NoAuth1').deleted_at).toBeNull();
  });

  it('lists only the caller’s live items, newest first', async () => {
    const { cookie, user } = await testLogin(10);
    const { user: other } = await testLogin(11);
    const now = Date.now();
    seed({ key: 'U10Link', createdBy: user.id, createdAt: now - 2000 });
    seed({
      key: 'U10Pste',
      createdBy: user.id,
      createdAt: now - 1000,
      kind: 'paste',
      targetUrl: null,
      content: 'x'.repeat(150),
    });
    seed({ key: 'U10Exp1', createdBy: user.id, expiresAt: now - 1000 });
    seed({ key: 'U10Dis1', createdBy: user.id, disabledAt: now });
    seed({ key: 'U10Del1', createdBy: user.id, deletedAt: now });
    seed({ key: 'U10Pur1', createdBy: user.id, targetUrl: null, purgedAt: now });
    seed({ key: 'U11Link', createdBy: other.id });

    const res = await list(cookie);

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const body = JSON.parse(res.body);
    expect(body.map((i: { key: string }) => i.key)).toEqual(['U10Pste', 'U10Link']);
    expect(body[0]).toMatchObject({
      kind: 'paste',
      shortUrl: `http://${hosts.short}/U10Pste`,
      targetUrl: null,
      preview: `${'x'.repeat(100)}…`,
    });
    expect(body[0]).not.toHaveProperty('content');
    expect(body[1]).toMatchObject({
      kind: 'link',
      shortUrl: `http://${hosts.short}/U10Link`,
      targetUrl: 'https://example.com/target?q=1',
      preview: null,
      createdAt: new Date(now - 2000).toISOString(),
    });
  });

  it('lets the owner delete an item: the short host then answers 410', async () => {
    const { cookie, user } = await testLogin(20);
    seed({ key: 'Del2001', createdBy: user.id });
    expect((await request('/Del2001', { host: hosts.short })).status).toBe(302);

    const res = await remove('Del2001', cookie);

    expect(res.status).toBe(204);
    expect((await request('/Del2001', { host: hosts.short })).status).toBe(410);
    const deleted = row('Del2001');
    expect(deleted).toMatchObject({ target_url: null, content: null, created_by: null });
    expect(deleted.deleted_at).toEqual(expect.any(Number));
    expect(deleted.purged_at).toBe(deleted.deleted_at);
    expect(JSON.parse((await list(cookie)).body)).toEqual([]);
    expect((await remove('Del2001', cookie)).status).toBe(404);
  });

  it('answers 404 to another user and leaves the item alone', async () => {
    const { user: owner } = await testLogin(30);
    const { cookie } = await testLogin(31);
    seed({ key: 'Own3001', createdBy: owner.id });

    const res = await remove('Own3001', cookie);

    expect(res.status).toBe(404);
    expect(row('Own3001')).toMatchObject({ created_by: owner.id, deleted_at: null, purged_at: null });
    expect((await request('/Own3001', { host: hosts.short })).status).toBe(302);
  });

  it('answers 404 for an unknown key', async () => {
    const { cookie } = await testLogin(40);

    expect((await remove('Unknwn1', cookie)).status).toBe(404);
  });

  it('renders the list on the dashboard page', async () => {
    const { cookie, user } = await testLogin(60);
    seed({ key: 'Ssr6001', createdBy: user.id, kind: 'paste', targetUrl: null, content: '<b>hi</b>' });

    const res = await request('/dashboard', { host: hosts.app, headers: { cookie } });

    expect(res.status).toBe(200);
    expect(res.body).toContain(`http://${hosts.short}/Ssr6001`);
    expect(res.body).toContain('&lt;b&gt;hi&lt;/b&gt;');
    expect(res.body).not.toContain('<b>hi</b>');
  });

  it('opens every item, a link included, on its view page (#100)', async () => {
    const { cookie, user } = await testLogin(61);
    seed({ key: 'Open6101', createdBy: user.id, targetUrl: 'https://example.com/dashboard-target' });
    seed({ key: 'Open6102', createdBy: user.id, kind: 'paste', targetUrl: null, content: 'hi' });
    seed({ key: 'Open6103', createdBy: user.id, kind: 'file', fileName: 'a.png', fileSize: 1, mimeType: 'image/png' });

    const res = await request('/dashboard', { host: hosts.app, headers: { cookie } });

    expect(res.status).toBe(200);
    for (const key of ['Open6101', 'Open6102', 'Open6103']) expect(res.body).toContain(`href="/view/${key}"`);
    expect(res.body).not.toContain('href="https://example.com/dashboard-target"');
  });

  it('renders the expiry select on the dashboard, set to 1 week', async () => {
    const { cookie } = await testLogin(61);

    const res = await request('/dashboard', { host: hosts.app, headers: { cookie } });

    expect(res.body).toContain('Expires in');
    expect(res.body).toContain('1 week');
  });

  it('renders the "Password protect" checkbox on the dashboard, unchecked', async () => {
    const { cookie } = await testLogin(62);

    const res = await request('/dashboard', { host: hosts.app, headers: { cookie } });

    expect(res.body).toContain('Password protect');
    // The field and its help show only once the box is checked.
    expect(res.body).not.toContain('The content is not encrypted');
  });

  it('renders the "Custom short URL" checkbox on the dashboard, unchecked', async () => {
    const { cookie } = await testLogin(63);

    const res = await request('/dashboard', { host: hosts.app, headers: { cookie } });

    expect(res.body).toContain('Custom short URL');
    // The key field shows only once the box is checked.
    expect(res.body).not.toContain('Letters, digits, - and _.');
  });

  it('shows the File tab on the dashboard to admins only', async () => {
    const admin = await testLogin(ADMIN_SUB);
    const user = await testLogin(64);

    const asAdmin = await request('/dashboard', { host: hosts.app, headers: { cookie: admin.cookie } });
    const asUser = await request('/dashboard', { host: hosts.app, headers: { cookie: user.cookie } });

    expect(asAdmin.body).toMatch(/>File</);
    expect(asAdmin.body).toContain('a text paste or a file');
    expect(asUser.body).not.toMatch(/>File</);
    expect(asUser.body).not.toContain('or a file');
  });

  it('GET /api/me answers 401 without a session', async () => {
    expect((await request('/api/me', { host: hosts.app })).status).toBe(401);
  });

  it.each([
    ['a user', '70', false],
    ['an admin', ADMIN_SUB, true],
  ])('GET /api/me tells %s whether they are an admin', async (_, sub, isAdmin) => {
    const { cookie } = await testLogin(sub);

    const res = await request('/api/me', { host: hosts.app, headers: { cookie } });

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(JSON.parse(res.body)).toEqual({ isAdmin });
  });

  it('does not exist on the short host', async () => {
    const { cookie } = await testLogin(50);

    expect((await list(cookie)).status).toBe(200);
    expect((await request('/api/items', { host: hosts.short, headers: { cookie } })).status).toBe(404);
  });
});
