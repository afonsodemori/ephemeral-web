import { setup } from '@nuxt/test-utils/e2e';
import { describe, expect, it } from 'vitest';
import { testEnv } from '../helpers/env';
import { hosts } from '../helpers/hosts';
import { request } from '../helpers/request';

describe('footer', async () => {
  await setup({ env: testEnv() });

  it('credits the author with the current year, linking out in a new window', async () => {
    const res = await request('/', { host: hosts.app });
    const footer = res.body.match(/<footer[\s\S]*?<\/footer>/)?.[0] ?? '';
    const link = footer.match(/<a[^>]*href="https:\/\/afonso\.dev"[^>]*>/)?.[0] ?? '';
    const text = footer.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');

    expect(text).toContain(`© ${new Date().getFullYear()} Afonso de Mori`);
    expect(link).toContain('target="_blank"');
    expect(link).toMatch(/rel="[^"]*noopener/);
  });
});
