import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { setup } from '@nuxt/test-utils/e2e';
import { describe, expect, it } from 'vitest';
import { testEnv } from '../helpers/env';
import { hosts } from '../helpers/hosts';
import { request } from '../helpers/request';
import { DAY_MS, seed as seedItem, type Seed } from '../helpers/seed';

describe('items:purge task', async () => {
  const env = testEnv();
  await setup({
    env,
    nuxtConfig: {
      serverHandlers: [
        {
          route: '/__test/run-purge',
          method: 'post',
          handler: fileURLToPath(new URL('../fixtures/server/run-purge.ts', import.meta.url)),
        },
      ],
    },
  });

  const seed = (item: Seed) => seedItem(env.NUXT_DATABASE_PATH, item);

  function rows() {
    const sqlite = new Database(env.NUXT_DATABASE_PATH);
    try {
      const all = sqlite.prepare('SELECT * FROM items ORDER BY key').all() as Record<string, unknown>[];
      return Object.fromEntries(all.map((r) => [r.key as string, r]));
    } finally {
      sqlite.close();
    }
  }

  it('tombstones expired items and keeps rows, keys and live items', async () => {
    const now = Date.now();
    seed({ key: 'Expired1', expiresAt: now - 1000 });
    seed({ key: 'ExpPaste', kind: 'paste', targetUrl: null, content: 'secret', expiresAt: now - DAY_MS });
    seed({ key: 'Live0001' });
    seed({ key: 'Forever1', expiresAt: null });
    seed({ key: 'Disabled', disabledAt: now - 2000, expiresAt: now - 1000 });
    seed({ key: 'Purged01', targetUrl: null, expiresAt: now - DAY_MS, purgedAt: now - 1000 });
    const before = rows();

    const res = await request('/__test/run-purge', { host: hosts.app, method: 'POST' });

    expect(res.status).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ purged: 3, abandoned: 0, orphans: 0 });

    const after = rows();
    expect(Object.keys(after)).toEqual(Object.keys(before));
    for (const key of ['Expired1', 'ExpPaste', 'Disabled']) {
      expect(after[key]).toMatchObject({ target_url: null, content: null, created_by: null });
      expect(after[key]!.purged_at).toEqual(expect.any(Number));
      expect(after[key]!.expires_at).toBe(before[key]!.expires_at);
      expect(after[key]!.disabled_at).toBe(before[key]!.disabled_at);
    }
    expect(after.Live0001).toEqual(before.Live0001);
    expect(after.Forever1).toEqual(before.Forever1);
    expect(after.Purged01).toEqual(before.Purged01);

    // The key stays taken: the short host still answers 410, not 404.
    expect((await request('/Expired1', { host: hosts.short })).status).toBe(410);
  });
});
