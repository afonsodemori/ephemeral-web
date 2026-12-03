import { setup } from '@nuxt/test-utils/e2e';
import { describe, expect, it } from 'vitest';
import { testEnv } from '../helpers/env';
import { hosts } from '../helpers/hosts';
import { request } from '../helpers/request';
import { seed } from '../helpers/seed';

describe('static icons', async () => {
  const env = testEnv();
  await setup({ env });

  it('links all three icons in the head on the app host', async () => {
    const res = await request('/', { host: hosts.app });
    const head = res.body.match(/<head>[\s\S]*?<\/head>/)?.[0] ?? '';
    const links = head.match(/<link[^>]*>/g) ?? [];
    const link = (href: string) => links.find((l) => l.includes(`href="${href}"`)) ?? '';

    expect(link('/favicon.ico')).toMatch(/rel="icon"/);
    expect(link('/favicon.ico')).toMatch(/sizes="32x32"/);
    expect(link('/favicon.svg')).toMatch(/rel="icon"/);
    expect(link('/favicon.svg')).toMatch(/type="image\/svg\+xml"/);
    expect(link('/apple-touch-icon.png')).toMatch(/rel="apple-touch-icon"/);
  });

  it.each([
    ['/favicon.svg', /^image\/svg\+xml/],
    ['/favicon.ico', /./],
    ['/apple-touch-icon.png', /^image\/png/],
  ])('serves %s on the app host', async (path, type) => {
    const res = await request(path, { host: hosts.app });

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(type);
  });

  // Nitro serves public/ before the host middleware: the icons answer on the short host too,
  // and short keys still route.
  it('serves /favicon.svg on the short host, where keys still route', async () => {
    seed(env.NUXT_DATABASE_PATH, { key: 'Icon001' });

    expect((await request('/favicon.svg', { host: hosts.short })).status).toBe(200);
    expect((await request('/Icon001', { host: hosts.short })).status).toBe(302);
  });
});
