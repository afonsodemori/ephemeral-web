import { setup } from '@nuxt/test-utils/e2e';
import { describe, expect, it } from 'vitest';
import { testEnv } from '../helpers/env';
import { hosts } from '../helpers/hosts';
import { request } from '../helpers/request';

describe('/robots.txt', async () => {
  await setup({ env: testEnv() });

  it('allows crawling on the app host', async () => {
    const res = await request('/robots.txt', { host: hosts.app });

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/^text\/plain/);
    expect(res.body).toContain('Allow: /');
    expect(res.body).not.toContain('Disallow');
  });

  it.each([
    ['short-link', hosts.short],
    ['user-content', hosts.content],
    ['unknown', 'example.com'],
  ])('disallows crawling on the %s host', async (_, host) => {
    const res = await request('/robots.txt', { host });

    expect(res.status).toBe(200);
    expect(res.body).toContain('Disallow: /');
  });

  // Servers that haven't switched to /health.json yet still check 127.0.0.1:3000/robots.txt.
  it('answers 200 on 127.0.0.1', async () => {
    const res = await request('/robots.txt', { host: '127.0.0.1:3000' });

    expect(res.status).toBe(200);
  });
});
