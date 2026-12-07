import type { OutgoingHttpHeaders } from 'node:http';
import Database from 'better-sqlite3';
import { setup } from '@nuxt/test-utils/e2e';
import { describe, expect, it } from 'vitest';
import { LOCALES } from '../../shared/i18n/locales';
import { legalLastUpdated } from '../../shared/utils/legal';
import { testEnv } from '../helpers/env';
import { hosts } from '../helpers/hosts';
import { request } from '../helpers/request';
import { seed } from '../helpers/seed';

// The app host's language (docs/specs/i18n.md): the `lang` cookie, then Accept-Language, then English.
describe('i18n', async () => {
  const env = testEnv();
  await setup({ env });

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

  // The pages and components (#105): every string is a message, in one sentence per kind.
  describe('pages', () => {
    const page = (path: string, headers: OutgoingHttpHeaders = {}) => request(path, { host: hosts.app, headers });
    const titleOf = (html: string) => html.match(/<title>([^<]*)<\/title>/)?.[1];
    const noteOf = (html: string) =>
      html.match(/<div[^>]*data-testid="legal-translation-note"[\s\S]*?<\/button>/)?.[0] ?? '';

    it('translates the landing page, its sign-in button and the agree sentence (es)', async () => {
      const res = await page('/', { 'accept-language': 'es' });

      expect(res.body).toContain('Enlaces cortos y textos que caducan');
      expect(res.body).toMatch(/<a[^>]*href="\/auth\/google"[\s\S]*?Iniciar sesión con Google/);
      const agree = res.body.match(/<p[^>]*>Al iniciar sesión[\s\S]*?<\/p>/)?.[0] ?? '';
      expect(agree).toMatch(/<a href="\/terms"[^>]*>Términos de uso<\/a>/);
      expect(agree).toMatch(/<a href="\/privacy"[^>]*>Política de privacidad<\/a>/);
      expect(agree.replace(/<[^>]+>/g, '')).toBe(
        'Al iniciar sesión aceptas los Términos de uso y la Política de privacidad.',
      );
    });

    it('serves the Catalan Terms with the note that English binds, and a way to read it', async () => {
      const res = await page('/terms', { 'accept-language': 'ca' });
      const note = noteOf(res.body);

      expect(titleOf(res.body)).toBe('Condicions d’ús · Ephemeral');
      expect(res.body).toContain('<h2>1. El servei</h2>');
      expect(res.body).toContain('<h2>7. Llei aplicable</h2>');
      expect(res.body).toContain('una persona física resident a Espanya');
      expect(res.body).toMatch(/<div lang="ca-ES"/);
      expect(note).toContain('Si difereix de la versió en anglès, preval la versió en anglès.');
      expect(note).toContain('Llegeix la versió en anglès');
    });

    it('serves the English Terms without the note', async () => {
      const res = await page('/terms');

      expect(res.body).toContain('<h2>1. The service</h2>');
      expect(res.body).toContain('a private individual in Spain');
      expect(res.body).not.toContain('data-testid="legal-translation-note"');
    });

    it('serves the Greek Privacy Policy, with its date in Greek', async () => {
      const res = await page('/privacy', { 'accept-language': 'el' });

      expect(htmlLang(res.body)).toBe('el-GR');
      expect(titleOf(res.body)).toBe('Πολιτική Απορρήτου · Ephemeral');
      expect(res.body).toContain(`Τελευταία ενημέρωση: ${legalLastUpdated('el-GR')}`);
      expect(legalLastUpdated('el-GR')).toMatch(/^\d{1,2} [Α-Ωα-ωά-ώ]+ \d{4}$/);
    });

    it('translates a paste’s page: its title and buttons (it)', async () => {
      seed(env.NUXT_DATABASE_PATH, { key: 'I18nPst1', kind: 'paste', targetUrl: null, content: 'ciao' });

      const res = await page('/view/I18nPst1', { 'accept-language': 'it' });

      expect(res.status).toBe(200);
      expect(titleOf(res.body)).toBe('Testo · Ephemeral');
      for (const label of ['Copia testo', 'Copia link', 'Scarica', 'Segnala'])
        expect(res.body).toContain(`${label}</span>`);
      expect(res.body).toContain('aria-label="Altre opzioni di copia"');
      // The sentence around Intl's relative time, in Italian too.
      expect(res.body).toMatch(/Scade (<!--\[-->)*<time[^>]*>tra 7 giorni<\/time>/);
    });

    it('asks for a protected paste’s password in its own sentence (fr)', async () => {
      seed(env.NUXT_DATABASE_PATH, { key: 'I18nPrt1', kind: 'paste', targetUrl: null, content: 'secret' });
      // The prompt only needs a hash to exist: nothing is unlocked here.
      const sqlite = new Database(env.NUXT_DATABASE_PATH);
      try {
        sqlite.prepare("UPDATE items SET password_hash = 'not-a-real-hash' WHERE key = 'I18nPrt1'").run();
      } finally {
        sqlite.close();
      }

      const res = await page('/view/I18nPrt1', { 'accept-language': 'fr' });

      expect(res.status).toBe(200);
      expect(res.body).toContain('Ce texte est protégé par un mot de passe');
      expect(res.body).toContain('Déverrouiller</span>');
      expect(res.body).not.toContain('secret');
    });
  });
});
