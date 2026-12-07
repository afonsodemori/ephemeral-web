import { setup } from '@nuxt/test-utils/e2e';
import { describe, expect, it } from 'vitest';
import { testEnv } from '../helpers/env';
import { hostEnv, hosts } from '../helpers/hosts';
import { request } from '../helpers/request';

describe('host routing', async () => {
  await setup({ env: testEnv() });

  describe('app host', () => {
    it('serves the landing page with security headers', async () => {
      const res = await request('/', { host: hosts.app });

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toMatch(/^text\/html/);
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
      expect(res.headers['x-frame-options']).toBe('DENY');
    });

    it('has no test login route in a normal build', async () => {
      const res = await request('/__test/login?providerUserId=1', { host: hosts.app });

      expect(res.status).toBe(404);
      expect(res.headers['set-cookie']).toBeUndefined();
    });

    it('renders the Nuxt error page for an unknown page', async () => {
      const res = await request('/does-not-exist', { host: hosts.app });

      expect(res.status).toBe(404);
      expect(res.headers['content-type']).toMatch(/^text\/html/);
    });
  });

  describe('short host', () => {
    it('redirects / to the app host', async () => {
      const res = await request('/', { host: hosts.short });

      expect(res.status).toBe(302);
      expect(res.headers.location).toBe(hostEnv.NUXT_PUBLIC_APP_URL);
    });

    it('has no API', async () => {
      const res = await request('/api/anything', { host: hosts.short });

      expect(res.status).toBe(404);
    });

    it.each(['/not.a.key', '/a/b', '/api/anything'])('answers the branded 404 for %s (not a key)', async (path) => {
      const res = await request(path, { host: hosts.short });

      expect(res.status).toBe(404);
      expect(res.headers['content-type']).toMatch(/^text\/html/);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.body).toContain("This link doesn't exist");
      expect(res.body).toContain('<html lang="en-US">');
      expect(res.headers['content-language']).toBe('en-US');
    });

    it('answers the branded 404 in Greek', async () => {
      const res = await request('/not.a.key', { host: hosts.short, headers: { 'accept-language': 'el' } });

      expect(res.status).toBe(404);
      expect(res.body).toContain('Αυτός ο σύνδεσμος δεν υπάρχει');
      expect(res.body).toContain('<html lang="el-GR">');
      expect(res.headers['content-language']).toBe('el-GR');
    });
  });

  it.each([
    ['user-content', hosts.content],
    ['unknown', 'example.com'],
  ])('answers 404 for everything on the %s host', async (_, host) => {
    for (const path of ['/', '/foo', '/api/anything', '/_i18n/hash/en-US/messages.json']) {
      const res = await request(path, { host });

      expect(res.status, path).toBe(404);
      expect(res.headers['content-type'], path).toMatch(/^text\/plain/);
    }
  });
});
