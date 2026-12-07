import { setup } from '@nuxt/test-utils/e2e';
import { beforeAll, describe, expect, it } from 'vitest';
import { testEnv } from '../helpers/env';
import { hosts } from '../helpers/hosts';
import { request } from '../helpers/request';
import { DAY_MS, seed as seedItem, type Seed } from '../helpers/seed';

const XSS = '<script>alert(1)</script>';

describe('paste view', async () => {
  const env = testEnv();
  await setup({ env });

  const seed = (item: Seed) => seedItem(env.NUXT_DATABASE_PATH, item);
  const paste = (item: Seed) => seed({ kind: 'paste', targetUrl: null, content: 'hello', ...item });

  const gone: [string, Seed][] = [
    ['expired', { key: 'PGone01', expiresAt: Date.now() - 1000 }],
    ['disabled', { key: 'PGone02', disabledAt: Date.now() }],
    ['deleted', { key: 'PGone03', deletedAt: Date.now() }],
    ['purged', { key: 'PGone04', content: null, expiresAt: Date.now() - DAY_MS, purgedAt: Date.now() }],
  ];
  // After setup's own beforeAll: the server has applied the migrations by then.
  beforeAll(() => {
    for (const [, item] of gone) paste(item);
  });

  describe('GET /api/items/:key', () => {
    it('returns a live paste without login', async () => {
      paste({ key: 'ApiLive1', content: 'line 1\nline 2' });

      const res = await request('/api/items/ApiLive1', { host: hosts.app });

      expect(res.status).toBe(200);
      expect(res.headers['x-robots-tag']).toBe('noindex');
      expect(res.headers['cache-control']).toBe('no-store');
      const body = JSON.parse(res.body);
      expect(body).toEqual({
        key: 'ApiLive1',
        kind: 'paste',
        protected: false,
        content: 'line 1\nline 2',
        markdown: false,
        contentUrl: `http://${hosts.content}/ApiLive1`,
        createdAt: expect.any(String),
        expiresAt: expect.any(String),
        owned: false,
      });
      expect(new Date(body.expiresAt).getTime()).toBeGreaterThan(Date.now());
    });

    it('answers 404 for an unknown key', async () => {
      const res = await request('/api/items/Unknown1', { host: hosts.app });

      expect(res.status).toBe(404);
    });

    it('answers 404 for an unprotected link key', async () => {
      seed({ key: 'ApiLink1' });

      const res = await request('/api/items/ApiLink1', { host: hosts.app });

      expect(res.status).toBe(404);
      expect(res.body).not.toContain('example.com');
    });

    it.each(gone)('answers 410 for a paste that is %s', async (_, item) => {
      const res = await request(`/api/items/${item.key}`, { host: hosts.app });

      expect(res.status).toBe(410);
      expect(res.body).not.toContain('hello');
    });

    it('is not served on the short host', async () => {
      paste({ key: 'ApiShrt1' });

      const res = await request('/api/items/ApiShrt1', { host: hosts.short });

      expect(res.status).toBe(404);
      expect(res.body).not.toContain('hello');
    });
  });

  describe('/view/:key', () => {
    it('renders a live paste without login', async () => {
      paste({ key: 'ViewLiv1', content: 'Hello from a paste' });

      const res = await request('/view/ViewLiv1', { host: hosts.app });

      expect(res.status).toBe(200);
      expect(res.body).toContain('Hello from a paste');
      // A Report button in the row above the content (#100), not a link below it. No Delete: not the owner's.
      expect(res.body).toContain('href="/report?key=ViewLiv1"');
      expect(res.body).toContain('Report</span>');
      expect(res.body).not.toContain('Report this paste');
      expect(res.body).not.toContain('Delete</span>');
    });

    it('sends noindex as a header and a meta tag', async () => {
      paste({ key: 'ViewLiv2' });

      const res = await request('/view/ViewLiv2', { host: hosts.app });

      expect(res.headers['x-robots-tag']).toBe('noindex');
      expect(res.body).toMatch(/<meta name="robots" content="noindex, nofollow">/);
    });

    it('HTML-escapes the content in the SSR output', async () => {
      paste({ key: 'ViewXss1', content: XSS });

      const res = await request('/view/ViewXss1', { host: hosts.app });

      expect(res.status).toBe(200);
      expect(res.body).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
      expect(res.body).not.toContain(XSS);
    });

    /** The anchor whose href is exactly `href`, or undefined. */
    const anchor = (body: string, href: string) =>
      body.match(new RegExp(`<a[^>]*href="${href.replace(/[?.]/g, '\\$&')}"[^>]*>`))?.[0];

    // #102: Preview (Markdown only), Raw and Download open the content host, never the app host.
    it('links a Markdown paste to Preview, Raw and Download on the content host', async () => {
      paste({ key: 'ViewMd01', content: '# Title\n\n<b>bold</b>', markdown: true });
      const contentUrl = `http://${hosts.content}/ViewMd01`;

      const api = JSON.parse((await request('/api/items/ViewMd01', { host: hosts.app })).body);
      expect(api).toMatchObject({ markdown: true, contentUrl });

      const res = await request('/view/ViewMd01', { host: hosts.app });

      expect(res.status).toBe(200);
      // Escaped text only on the app host: never rendered there.
      expect(res.body).toContain('# Title');
      expect(res.body).toContain('&lt;b&gt;bold&lt;/b&gt;');
      expect(res.body).not.toContain('<h1>Title</h1>');
      for (const href of [contentUrl, `${contentUrl}?raw`]) {
        const link = anchor(res.body, href);
        expect(link, href).toBeDefined();
        expect(link).toContain('target="_blank"');
        expect(link).toContain('rel="noopener noreferrer"');
      }
      expect(res.body).toContain('Preview</span>');
      expect(res.body).toContain('Raw</span>');
      expect(anchor(res.body, `${contentUrl}?download`)).toContain('rel="noopener noreferrer"');
      expect(res.body).toContain('aria-label="More copy options"');
      expect(res.body).not.toContain('<iframe');
    });

    it('links a plain paste to Raw and Download, with no Preview', async () => {
      paste({ key: 'ViewTxt1', content: '# not markdown' });
      const contentUrl = `http://${hosts.content}/ViewTxt1`;

      const res = await request('/view/ViewTxt1', { host: hosts.app });

      expect(res.status).toBe(200);
      expect(anchor(res.body, contentUrl)).toContain('target="_blank"');
      expect(res.body).toContain('Raw</span>');
      expect(res.body).not.toContain('Preview</span>');
      expect(res.body).not.toContain(`${contentUrl}?raw`);
      expect(anchor(res.body, `${contentUrl}?download`)).toBeDefined();
      expect(res.body).toContain('Copy text');
      expect(res.body).toContain('aria-label="More copy options"');
    });

    it('answers 404 with a friendly page for an unknown key', async () => {
      const res = await request('/view/Unknown1', { host: hosts.app });

      expect(res.status).toBe(404);
      expect(res.headers['x-robots-tag']).toBe('noindex');
      expect(res.body).toContain('This content doesn&#39;t exist');
    });

    it('answers 404 for a link key', async () => {
      seed({ key: 'ViewLnk1' });

      const res = await request('/view/ViewLnk1', { host: hosts.app });

      expect(res.status).toBe(404);
      expect(res.body).not.toContain('example.com/target');
    });

    it.each(gone)('answers 410 with a friendly page for a paste that is %s', async (_, item) => {
      const res = await request(`/view/${item.key}`, { host: hosts.app });

      expect(res.status).toBe(410);
      expect(res.headers['x-robots-tag']).toBe('noindex');
      expect(res.body).toContain('This content has expired or was removed');
    });

    it('renders an uploaded image from the content host, with its name and a download link', async () => {
      seed({ key: 'ViewImg1', kind: 'file', fileName: 'holiday.png', fileSize: 2048, mimeType: 'image/png' });
      const contentUrl = `http://${hosts.content}/ViewImg1`;

      const res = await request('/view/ViewImg1', { host: hosts.app });

      expect(res.status).toBe(200);
      const img = res.body.match(/<img[^>]*>/)?.[0] ?? '';
      expect(img).toContain(`src="${contentUrl}"`);
      expect(img).toContain('alt="holiday.png"');
      expect(res.body).toContain('holiday.png');
      expect(res.body).toContain('2 kB');
      expect(res.body).toContain(`href="${contentUrl}?download"`);
      expect(res.body).toContain('aria-label="More copy options"');
      expect(res.body).not.toContain('Copy direct link');
      expect(res.body).toContain('href="/report?key=ViewImg1"');
      expect(res.headers['x-robots-tag']).toBe('noindex');
      expect(res.body).toMatch(/<meta name="robots" content="noindex, nofollow">/);
    });

    /** The Download button: an anchor to `?download` labelled "Download" (the player's fallback link isn't). */
    const downloadButton = (body: string, key: string) =>
      body.match(
        new RegExp(`<a[^>]*href="http://${hosts.content}/${key}\\?download"[^>]*>(?:(?!</a>).)*>Download</span>`, 's'),
      )?.[0];

    const video = (key: string, transcodeStatus: Seed['transcodeStatus']) =>
      seed({
        key,
        kind: 'file',
        fileName: 'clip.mp4',
        fileSize: 4096,
        mimeType: 'video/mp4',
        originalPlayable: true,
        transcodeStatus,
      });

    it('downloads a video’s original from the Download button, with the transcoded one in its menu', async () => {
      video('ViewVid1', 'queued');

      const res = await request('/view/ViewVid1', { host: hosts.app });

      expect(res.status).toBe(200);
      expect(downloadButton(res.body, 'ViewVid1')).toContain('rel="noopener noreferrer"');
      expect(res.body).toContain('aria-label="More download options"');
      expect(res.body).toContain('aria-label="More copy options"');
    });

    it('offers a plain Download button for a video that gets no transcoded version', async () => {
      // No job: a video without a picture, like an MP4 every browser plays, gets no copy.
      video('ViewVid2', null);

      const res = await request('/view/ViewVid2', { host: hosts.app });

      expect(res.status).toBe(200);
      expect(downloadButton(res.body, 'ViewVid2')).toContain('rel="noopener noreferrer"');
      expect(res.body).not.toContain('aria-label="More download options"');
      expect(res.body).toContain('aria-label="More copy options"');
    });

    it('answers 410 with the kind-neutral copy for a removed file', async () => {
      seed({
        key: 'ViewImg2',
        kind: 'file',
        fileName: 'gone.png',
        fileSize: 10,
        mimeType: 'image/png',
        deletedAt: Date.now(),
      });

      const res = await request('/view/ViewImg2', { host: hosts.app });

      expect(res.status).toBe(410);
      expect(res.body).toContain('This content has expired or was removed');
      expect(res.body).not.toContain('gone.png');
    });
  });
});
