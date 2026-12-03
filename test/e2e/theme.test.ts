import { setup } from '@nuxt/test-utils/e2e';
import { describe, expect, it } from 'vitest';
import { testEnv } from '../helpers/env';
import { hosts } from '../helpers/hosts';
import { request } from '../helpers/request';

describe('theme', async () => {
  await setup({ env: testEnv() });

  it('maps the primary color to amber', async () => {
    const res = await request('/', { host: hosts.app });
    const colors = res.body.match(/<style id="nuxt-ui-colors"[^>]*>([\s\S]*?)<\/style>/)?.[1];

    expect(res.status).toBe(200);
    expect(colors).toMatch(/--ui-color-primary-500:\s*var\(--color-amber-500[,)]/);
  });

  it('overrides the primary shade: 700 in light mode, then 400 in dark mode', async () => {
    const res = await request('/', { host: hosts.app });
    const inline = [...res.body.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]);
    const hrefs = [...res.body.matchAll(/<link[^>]*rel="stylesheet"[^>]*>/g)]
      .map((m) => m[0].match(/href="([^"]+)"/)?.[1])
      .filter((href): href is string => !!href);
    const linked = await Promise.all(hrefs.map(async (href) => (await request(href, { host: hosts.app })).body));
    const css = [...inline, ...linked].join('\n');

    // Nuxt UI's own layered rules also set 400 on .dark, so look for ours after the :root one.
    const light = css.search(/:root\s*\{[^}]*--ui-primary:\s*var\(--ui-color-primary-700\)/);
    expect(light).toBeGreaterThanOrEqual(0);
    expect(css.slice(light)).toMatch(/\.dark\s*\{[^}]*--ui-primary:\s*var\(--ui-color-primary-400\)/);
  });
});
