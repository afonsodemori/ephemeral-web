import { setup } from '@nuxt/test-utils/e2e';
import { describe, expect, it } from 'vitest';
import { legal } from '../../shared/utils/legal';
import { testEnv } from '../helpers/env';
import { hosts } from '../helpers/hosts';
import { request } from '../helpers/request';

describe('legal pages', async () => {
  await setup({ env: testEnv() });

  it.each(['/terms', '/privacy'])('serves %s on the app host, indexable', async (path) => {
    const res = await request(path, { host: hosts.app });

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/^text\/html/);
    expect(res.body).toContain(legal.operator);
    expect(res.body).not.toContain('noindex');
    expect(res.headers['x-robots-tag']).toBeUndefined();
  });

  it.each(['/terms', '/privacy'])('names Google as the sign-in provider on %s, not GitHub', async (path) => {
    const res = await request(path, { host: hosts.app });

    expect(res.body).toContain('Google account');
    expect(res.body).not.toMatch(/github/i);
  });

  // `/privacy` is 7 characters, so it reaches the redirect route as an unknown key; `/terms` stops at the middleware.
  it.each(['/terms', '/privacy'])('answers 404 for %s on the short host', async (path) => {
    const res = await request(path, { host: hosts.short });

    expect(res.status).toBe(404);
  });

  it('links both pages from the sign-in notice on the landing page', async () => {
    const res = await request('/', { host: hosts.app });

    expect(res.body).toContain('By signing in you agree to the');
    expect(res.body).toMatch(/href="\/terms"[^>]*>Terms of Use</);
    expect(res.body).toMatch(/href="\/privacy"[^>]*>Privacy Policy</);
  });
});
