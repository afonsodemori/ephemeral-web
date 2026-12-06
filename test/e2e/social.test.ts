import { setup } from '@nuxt/test-utils/e2e';
import { describe, expect, it } from 'vitest';
import { testEnv } from '../helpers/env';
import { hosts } from '../helpers/hosts';
import { request } from '../helpers/request';
import { seed } from '../helpers/seed';

/** The `content` of `<meta property|name="…">` in the page's `<head>`, or undefined. */
function meta(body: string, name: string): string | undefined {
  const head = body.match(/<head>[\s\S]*?<\/head>/)?.[0] ?? '';
  const tag = (head.match(/<meta[^>]*>/g) ?? []).find((m) => new RegExp(`(property|name)="${name}"`).test(m));
  return tag?.match(/content="([^"]*)"/)?.[1];
}

describe('manifest and social preview', async () => {
  const env = testEnv();
  await setup({ env });

  it('links the manifest and has the OG and Twitter meta on the app host', async () => {
    const res = await request('/', { host: hosts.app });

    const manifest = res.body.match(/<link[^>]*href="\/site\.webmanifest"[^>]*>/)?.[0] ?? '';
    expect(manifest).toMatch(/rel="manifest"/);
    expect(meta(res.body, 'og:title')).toBe('Ephemeral: short links and pastes that expire');
    expect(meta(res.body, 'og:description')).toMatch(/expires when you choose, within 7 days/);
    expect(meta(res.body, 'og:image')).toBe(`http://${hosts.app}/og-image.png`);
    expect(meta(res.body, 'og:image:width')).toBe('1200');
    expect(meta(res.body, 'og:image:height')).toBe('630');
    expect(meta(res.body, 'twitter:card')).toBe('summary_large_image');
  });

  it.each(['/terms', '/privacy'])('has page-specific OG meta on %s', async (path) => {
    const res = await request(path, { host: hosts.app });

    expect(meta(res.body, 'og:title')).toMatch(/· Ephemeral$/);
    expect(meta(res.body, 'og:description')).toBeTruthy();
    expect(meta(res.body, 'og:image')).toBe(`http://${hosts.app}/og-image.png`);
  });

  it('gives paste pages a generic preview, without the paste text or key', async () => {
    seed(env.NUXT_DATABASE_PATH, { key: 'OgPaste1', kind: 'paste', targetUrl: null, content: 'secret words' });
    const res = await request('/view/OgPaste1', { host: hosts.app });
    const preview = ['og:title', 'og:description', 'og:image'].map((n) => meta(res.body, n) ?? '').join(' ');

    expect(meta(res.body, 'og:title')).toBe('Paste · Ephemeral');
    expect(meta(res.body, 'og:description')).toBe('A text paste shared with Ephemeral.');
    expect(preview).not.toMatch(/secret words|OgPaste1/);
  });

  it('gives file pages a generic preview, without the name, the image or the key', async () => {
    seed(env.NUXT_DATABASE_PATH, {
      key: 'OgFile01',
      kind: 'file',
      fileName: 'secret-plans.png',
      fileSize: 1234,
      mimeType: 'image/png',
    });
    const res = await request('/view/OgFile01', { host: hosts.app });
    const preview = ['og:title', 'og:description', 'og:image'].map((n) => meta(res.body, n) ?? '').join(' ');

    expect(meta(res.body, 'og:title')).toBe('File · Ephemeral');
    expect(meta(res.body, 'og:description')).toBe('A file shared with Ephemeral.');
    expect(meta(res.body, 'og:image')).toBe(`http://${hosts.app}/og-image.png`);
    expect(preview).not.toMatch(/secret-plans|OgFile01/);
  });

  it.each([
    ['/site.webmanifest', /^application\/manifest\+json/],
    ['/icon-192.png', /^image\/png/],
    ['/icon-512.png', /^image\/png/],
    ['/icon-maskable-512.png', /^image\/png/],
    ['/og-image.png', /^image\/png/],
  ])('serves %s on the app host', async (path, type) => {
    const res = await request(path, { host: hosts.app });

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(type);
  });

  // Only public/ files answer on the other hosts: they never render the app shell or its meta.
  it.each([
    [hosts.short, '/'],
    [hosts.short, '/NoSuch1'],
    [hosts.content, '/'],
    [hosts.content, '/NoSuch1'],
  ])('has no app meta on %s%s', async (host, path) => {
    const res = await request(path, { host });

    expect(res.body).not.toMatch(/og:|twitter:|rel="manifest"/);
  });

  it.each([hosts.short, hosts.content])('serves /og-image.png on %s too', async (host) => {
    expect((await request('/og-image.png', { host })).status).toBe(200);
  });
});
