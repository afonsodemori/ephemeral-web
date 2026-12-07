import type { OutgoingHttpHeaders } from 'node:http';
import { setup } from '@nuxt/test-utils/e2e';
import { describe, expect, it } from 'vitest';
import { LOCALES } from '../../shared/i18n/locales';
import { testEnv } from '../helpers/env';
import { hosts } from '../helpers/hosts';
import { request } from '../helpers/request';

// The app host's language (docs/specs/i18n.md): the `lang` cookie, then Accept-Language, then English.
describe('i18n', async () => {
  await setup({ env: testEnv() });

  const home = (headers: OutgoingHttpHeaders = {}) => request('/', { host: hosts.app, headers });
  const htmlLang = (html: string) => html.match(/<html[^>]*\slang="([^"]*)"/)?.[1];
  const footerOf = (html: string) => html.match(/<footer[\s\S]*?<\/footer>/)?.[0] ?? '';
  const footerText = (html: string) =>
    footerOf(html)
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ');

  it('is English without Accept-Language', async () => {
    const res = await home();

    expect(res.status).toBe(200);
    expect(htmlLang(res.body)).toBe('en-US');
    expect(res.body).toContain('<meta property="og:locale" content="en_US">');
    for (const label of ['Terms', 'Privacy', 'Report abuse']) expect(footerText(res.body)).toContain(label);
  });

  it('follows Accept-Language, matched on the primary subtag', async () => {
    const res = await home({ 'accept-language': 'pt-PT' });

    expect(htmlLang(res.body)).toBe('pt-BR');
    expect(res.body).toContain('<meta property="og:locale" content="pt_BR">');
    expect(footerText(res.body)).toContain('Privacidade');
  });

  it('falls back to English for a language it does not speak', async () => {
    const res = await home({ 'accept-language': 'de-DE' });

    expect(htmlLang(res.body)).toBe('en-US');
  });

  it('prefers the lang cookie over Accept-Language', async () => {
    const res = await home({ cookie: 'lang=el-GR', 'accept-language': 'fr' });

    expect(htmlLang(res.body)).toBe('el-GR');
    expect(footerText(res.body)).toContain('Απόρρητο');
  });

  it('ignores an unknown lang cookie', async () => {
    const res = await home({ cookie: 'lang=xx', 'accept-language': 'es' });

    expect(htmlLang(res.body)).toBe('es-ES');
  });

  it.each([{}, { 'accept-language': 'it-IT' }])('sets no lang cookie on a first visit (%j)', async (headers) => {
    const res = await home(headers);
    const cookies = res.headers['set-cookie'] ?? [];

    expect(cookies.filter((cookie) => /^lang=/i.test(cookie))).toEqual([]);
  });

  it('tells caches the HTML depends on Accept-Language and Cookie', async () => {
    const res = await home();
    const vary = (res.headers.vary ?? '').split(',').map((value) => value.trim().toLowerCase());

    expect(res.headers['content-type']).toMatch(/^text\/html/);
    expect(vary).toContain('accept-language');
    expect(vary).toContain('cookie');
  });

  it('has a language select in the footer, showing the current language with its flag and own name', async () => {
    const english = footerOf((await home()).body);
    const catalan = footerOf((await home({ 'accept-language': 'ca' })).body);
    const select = (footer: string) =>
      footer.match(/<button[^>]*data-testid="language-select"[^>]*>[\s\S]*?<\/button>/)?.[0] ?? '';

    expect(select(english)).toContain('aria-label="Language"');
    expect(select(english)).toContain('<span lang="en-US">English</span>');
    expect(select(english)).toMatch(/<img[^>]*src="\/flags\/en-US\.svg"/);
    expect(select(catalan)).toContain('aria-label="Idioma"');
    expect(select(catalan)).toContain('<span lang="ca-ES">Català</span>');
    expect(select(catalan)).toMatch(/<img[^>]*src="\/flags\/ca-ES\.svg"/);
    // Decorative: an empty alt (Vue renders it as a bare `alt`).
    expect(select(catalan)).toMatch(/<img[^>]*\salt(="")?[\s>]/);
  });

  it.each(LOCALES.map(({ code }) => code))('serves the %s flag', async (code) => {
    const res = await request(`/flags/${code}.svg`, { host: hosts.app });

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/^image\/svg\+xml/);
  });
});
