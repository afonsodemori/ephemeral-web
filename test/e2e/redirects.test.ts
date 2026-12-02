import Database from 'better-sqlite3';
import { setup } from '@nuxt/test-utils/e2e';
import { describe, expect, it } from 'vitest';
import { testEnv } from '../helpers/env';
import { hostEnv, hosts } from '../helpers/hosts';
import { request } from '../helpers/request';

const DAY_MS = 24 * 60 * 60 * 1000;

interface Seed {
  key: string;
  kind?: 'link' | 'paste';
  targetUrl?: string | null;
  content?: string | null;
  expiresAt?: number | null;
  disabledAt?: number;
  deletedAt?: number;
  purgedAt?: number;
}

describe('short-host redirects', async () => {
  const env = testEnv();
  await setup({ env });

  /** Inserts an item row directly, live for 7 days unless told otherwise. */
  function seed(item: Seed) {
    const now = Date.now();
    const sqlite = new Database(env.NUXT_DATABASE_PATH);
    try {
      sqlite
        .prepare(
          `INSERT INTO items (key, kind, target_url, content, created_at, expires_at, disabled_at, deleted_at, purged_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          item.key,
          item.kind ?? 'link',
          item.targetUrl === undefined ? 'https://example.com/target?q=1' : item.targetUrl,
          item.content ?? null,
          now,
          item.expiresAt === undefined ? now + 7 * DAY_MS : item.expiresAt,
          item.disabledAt ?? null,
          item.deletedAt ?? null,
          item.purgedAt ?? null,
        );
    } finally {
      sqlite.close();
    }
  }

  it('redirects a live link to its target with 302', async () => {
    seed({ key: 'Link001' });

    const res = await request('/Link001', { host: hosts.short });

    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('https://example.com/target?q=1');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('redirects a live paste to its page on the app host', async () => {
    seed({ key: 'Paste001', kind: 'paste', targetUrl: null, content: 'hello' });

    const res = await request('/Paste001', { host: hosts.short });

    expect(res.status).toBe(302);
    expect(res.headers.location).toBe(`${hostEnv.NUXT_PUBLIC_APP_URL}/view/Paste001`);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('answers 404 with a small HTML page for an unknown key', async () => {
    const res = await request('/Unknown1', { host: hosts.short });

    expect(res.status).toBe(404);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['content-type']).toMatch(/^text\/html/);
    expect(res.headers.location).toBeUndefined();
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(res.body).toContain("This link doesn't exist");
    expect(res.body).toContain(`href="${hostEnv.NUXT_PUBLIC_APP_URL}"`);
  });

  it('treats keys as case-sensitive', async () => {
    seed({ key: 'CaseKey' });

    const res = await request('/cASEkEY', { host: hosts.short });

    expect(res.status).toBe(404);
  });

  it.each<[string, Seed]>([
    ['expired', { key: 'Gone001', expiresAt: Date.now() - 1000 }],
    ['disabled', { key: 'Gone002', disabledAt: Date.now() }],
    ['deleted', { key: 'Gone003', deletedAt: Date.now() }],
    ['purged', { key: 'Gone004', targetUrl: null, expiresAt: Date.now() - DAY_MS, purgedAt: Date.now() }],
    ['a purged paste', { key: 'Gone005', kind: 'paste', targetUrl: null, purgedAt: Date.now() }],
  ])('answers 410 for %s', async (_, item) => {
    seed(item);

    const res = await request(`/${item.key}`, { host: hosts.short });

    expect(res.status).toBe(410);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['content-type']).toMatch(/^text\/html/);
    expect(res.headers.location).toBeUndefined();
    expect(res.body).toContain('This link has expired or was removed');
    expect(res.body).toContain(`href="${hostEnv.NUXT_PUBLIC_APP_URL}"`);
  });

  it.each(['/abc12', '/abcd12345', '/abc-123', '/Link001/extra'])('answers 404 for %s (not a key)', async (path) => {
    const res = await request(path, { host: hosts.short });

    expect(res.status).toBe(404);
    expect(res.headers.location).toBeUndefined();
  });

  it('does not redirect a key on the app host', async () => {
    seed({ key: 'AppHost' });

    const res = await request('/AppHost', { host: hosts.app });

    expect(res.status).toBe(404);
    expect(res.headers.location).toBeUndefined();
  });
});
