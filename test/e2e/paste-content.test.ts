import { setup } from '@nuxt/test-utils/e2e';
import { beforeAll, describe, expect, it } from 'vitest';
import { testEnv } from '../helpers/env';
import { hosts } from '../helpers/hosts';
import { request } from '../helpers/request';
import { DAY_MS, seed as seedItem, type Seed } from '../helpers/seed';

// Pastes on the user-content host (#102): plain text, rendered Markdown, `?raw` and `?download`.
// Protected pastes (signed URLs) are covered in unlock.test.ts.

const CSP = "sandbox; default-src 'none'; frame-ancestors 'none'";
const MARKDOWN_CSP =
  "sandbox allow-popups allow-popups-to-escape-sandbox; default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'";
const SHARED_HEADERS = {
  'x-content-type-options': 'nosniff',
  'cache-control': 'private, max-age=300',
  'x-robots-tag': 'noindex, nofollow',
  'referrer-policy': 'no-referrer',
  'cross-origin-resource-policy': 'cross-origin',
};
const TEXT = 'Línea 1 😀\n<script>alert(1)</script>\n';
const MARKDOWN = '# Título\n\nSee [the docs](https://example.com/docs).\n\n<script>alert(1)</script>\n';

describe('pastes on the user-content host', async () => {
  const env = testEnv();
  await setup({ env });

  const seed = (item: Seed) => seedItem(env.NUXT_DATABASE_PATH, item);
  const paste = (item: Seed) => seed({ kind: 'paste', targetUrl: null, content: TEXT, ...item });
  const content = (path: string, method = 'GET', headers = {}) =>
    request(path, { host: hosts.content, method, headers });

  beforeAll(() => {
    paste({ key: 'PlainP01' });
    paste({ key: 'MdPaste1', content: MARKDOWN, markdown: true });
  });

  it('serves a plain paste as UTF-8 text, inline, with the shared headers', async () => {
    const res = await content('/PlainP01');

    expect(res.status).toBe(200);
    expect(res.body).toBe(TEXT);
    expect(res.headers).toMatchObject({
      'content-type': 'text/plain; charset=utf-8',
      'content-length': String(Buffer.byteLength(TEXT)),
      'content-security-policy': CSP,
      'content-disposition': `inline; filename="PlainP01.txt"; filename*=UTF-8''PlainP01.txt`,
      ...SHARED_HEADERS,
    });

    const raw = await content('/PlainP01?raw');
    expect(raw.body).toBe(TEXT);
    expect(raw.headers['content-type']).toBe('text/plain; charset=utf-8');
  });

  it('downloads a plain paste as <key>.txt', async () => {
    const res = await content('/PlainP01?download');

    expect(res.status).toBe(200);
    expect(res.body).toBe(TEXT);
    expect(res.headers['content-disposition']).toBe(
      `attachment; filename="PlainP01.txt"; filename*=UTF-8''PlainP01.txt`,
    );
  });

  it('renders a Markdown paste as a scriptless page', async () => {
    const res = await content('/MdPaste1');

    expect(res.status).toBe(200);
    expect(res.headers).toMatchObject({
      'content-type': 'text/html; charset=utf-8',
      'content-length': String(res.raw.length),
      'content-security-policy': MARKDOWN_CSP,
      ...SHARED_HEADERS,
    });
    expect(res.headers['content-disposition']).toBeUndefined();
    expect(res.body).toContain('<title>MdPaste1.md</title>');
    expect(res.body).toContain('<h1>Título</h1>');
    expect(res.body).toContain(
      '<a href="https://example.com/docs" target="_blank" rel="noopener noreferrer nofollow ugc">the docs</a>',
    );
    expect(res.body).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(res.body).not.toContain('<script');
  });

  it('sends a Markdown paste’s source with ?raw, and downloads it as <key>.md', async () => {
    const raw = await content('/MdPaste1?raw');
    expect(raw.status).toBe(200);
    expect(raw.body).toBe(MARKDOWN);
    expect(raw.headers).toMatchObject({
      'content-type': 'text/plain; charset=utf-8',
      'content-security-policy': CSP,
      'content-disposition': `inline; filename="MdPaste1.md"; filename*=UTF-8''MdPaste1.md`,
    });

    const download = await content('/MdPaste1?download');
    expect(download.body).toBe(MARKDOWN);
    expect(download.headers['content-disposition']).toBe(
      `attachment; filename="MdPaste1.md"; filename*=UTF-8''MdPaste1.md`,
    );
  });

  it('answers HEAD with the same headers and no body', async () => {
    for (const path of ['/PlainP01', '/MdPaste1']) {
      const get = await content(path);
      const head = await content(path, 'HEAD');

      expect(head.status).toBe(200);
      expect(head.headers['content-type']).toBe(get.headers['content-type']);
      expect(head.headers['content-length']).toBe(get.headers['content-length']);
      expect(head.raw.length).toBe(0);
    }
  });

  it('ignores Range: always the whole paste, without Accept-Ranges or Last-Modified', async () => {
    const res = await content('/PlainP01', 'GET', { range: 'bytes=0-3' });

    expect(res.status).toBe(200);
    expect(res.body).toBe(TEXT);
    expect(res.headers['accept-ranges']).toBeUndefined();
    expect(res.headers['last-modified']).toBeUndefined();
  });

  it.each<[string, Seed]>([
    ['expired', { key: 'PGoneC01', expiresAt: Date.now() - 1000 }],
    ['deleted', { key: 'PGoneC02', deletedAt: Date.now() }],
    ['purged', { key: 'PGoneC03', content: null, expiresAt: Date.now() - DAY_MS, purgedAt: Date.now() }],
  ])('answers a plain-text 410 for a paste that is %s', async (_, item) => {
    paste(item);

    const res = await content(`/${item.key}`);

    expect(res.status).toBe(410);
    expect(res.headers['content-type']).toBe('text/plain; charset=utf-8');
    expect(res.body).toBe('Gone\n');
  });

  it('answers a plain-text 404 for a link', async () => {
    seed({ key: 'LinkC001' });

    const res = await content('/LinkC001');

    expect(res.status).toBe(404);
    expect(res.body).toBe('Not Found\n');
  });
});
