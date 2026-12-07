import { setup } from '@nuxt/test-utils/e2e';
import { describe, expect, it } from 'vitest';
import { testEnv } from '../helpers/env';
import { hostEnv, hosts } from '../helpers/hosts';
import { request } from '../helpers/request';
import { DAY_MS, seed as seedItem, type Seed } from '../helpers/seed';

describe('short-host redirects', async () => {
  const env = testEnv();
  await setup({ env });

  const seed = (item: Seed) => seedItem(env.NUXT_DATABASE_PATH, item);

  it('redirects a live link to its target with 302', async () => {
    seed({ key: 'Link001' });

    const res = await request('/Link001', { host: hosts.short });

    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('https://example.com/target?q=1');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('redirects a live paste to its page on the app host', async () => {
    seed({ key: 'Paste001', kind: 'paste', targetUrl: null, content: 'hello' });

    const res = await request('/Paste001', { host: hosts.short });

    expect(res.status).toBe(302);
    expect(res.headers.location).toBe(`${hostEnv.NUXT_PUBLIC_APP_URL}/view/Paste001`);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('answers 404 with a small HTML page for an unknown key', async () => {
    const res = await request('/Unknown1', { host: hosts.short });

    expect(res.status).toBe(404);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['content-type']).toMatch(/^text\/html/);
    expect(res.headers.location).toBeUndefined();
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(res.body).toContain("This link doesn't exist");
    expect(res.body).toContain(`href="${hostEnv.NUXT_PUBLIC_APP_URL}"`);
  });

  it.each(['my-link', 'x', 'docs_2024', 'a'.repeat(32)])('redirects the custom key %s', async (key) => {
    seed({ key });

    const res = await request(`/${key}`, { host: hosts.short });

    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('https://example.com/target?q=1');
  });

  it('redirects a paste with a custom key to its page on the app host', async () => {
    seed({ key: 'my_paste', kind: 'paste', targetUrl: null, content: 'hello' });

    const res = await request('/my_paste', { host: hosts.short });

    expect(res.status).toBe(302);
    expect(res.headers.location).toBe(`${hostEnv.NUXT_PUBLIC_APP_URL}/view/my_paste`);
  });

  it('treats keys as case-sensitive', async () => {
    seed({ key: 'CaseKey' });

    const res = await request('/cASEkEY', { host: hosts.short });

    expect(res.status).toBe(404);
  });

  it.each<[string, Seed]>([
    ['expired', { key: 'Gone001', expiresAt: Date.now() - 1000 }],
    ['disabled', { key: 'Gone002', disabledAt: Date.now() }],
    ['deleted', { key: 'Gone003', deletedAt: Date.now() }],
    ['purged', { key: 'Gone004', targetUrl: null, expiresAt: Date.now() - DAY_MS, purgedAt: Date.now() }],
    ['a purged paste', { key: 'Gone005', kind: 'paste', targetUrl: null, purgedAt: Date.now() }],
    ['an expired custom key', { key: 'gone-custom', expiresAt: Date.now() - 1000 }],
  ])('answers 410 for %s', async (_, item) => {
    seed(item);

    const res = await request(`/${item.key}`, { host: hosts.short });

    expect(res.status).toBe(410);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['content-type']).toMatch(/^text\/html/);
    expect(res.headers.location).toBeUndefined();
    expect(res.body).toContain('This link has expired or was removed');
    expect(res.body).toContain(`href="${hostEnv.NUXT_PUBLIC_APP_URL}"`);
  });

  it.each(['/abc.123', `/${'a'.repeat(33)}`, '/Link001/extra'])('answers 404 for %s (not a key)', async (path) => {
    const res = await request(path, { host: hosts.short });

    expect(res.status).toBe(404);
    expect(res.headers.location).toBeUndefined();
  });

  it('shows the branded page with the mark and its headers', async () => {
    const res = await request('/Brand001', { host: hosts.short });

    expect(res.status).toBe(404);
    expect(res.body).toContain('<span>Ephemeral</span>');
    expect(res.body).toContain('fill-rule="evenodd"');
    expect(res.body).toContain('<html lang="en-US">');
    expect(res.headers['content-language']).toBe('en-US');
    expect(res.headers.vary).toMatch(/Accept-Language/i);
    expect(res.headers['content-security-policy']).toBe(
      "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'",
    );
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('answers in the browser language', async () => {
    const res = await request('/Unknown2', { host: hosts.short, headers: { 'accept-language': 'pt-BR,pt;q=0.9' } });

    expect(res.status).toBe(404);
    expect(res.body).toContain('Este link não existe');
    expect(res.body).toContain('Ir para Ephemeral');
    expect(res.body).toContain('<html lang="pt-BR">');
    expect(res.headers['content-language']).toBe('pt-BR');
    expect(res.headers.vary).toMatch(/Accept-Language/i);
  });

  it('answers 410 in the browser language', async () => {
    seed({ key: 'GoneFr1', expiresAt: Date.now() - 1000 });

    const res = await request('/GoneFr1', { host: hosts.short, headers: { 'accept-language': 'fr-CA' } });

    expect(res.status).toBe(410);
    expect(res.body).toContain('Ce lien a expiré ou a été supprimé');
    expect(res.body).toContain('<html lang="fr-FR">');
  });

  it.each([
    ['es', 'es-ES', 'Este enlace no existe'],
    ['it-IT', 'it-IT', 'Questo link non esiste'],
    ['ca-ES', 'ca-ES', 'Aquest enllaç no existeix'],
    ['el', 'el-GR', 'Αυτός ο σύνδεσμος δεν υπάρχει'],
    ['de-DE', 'en-US', "This link doesn't exist"],
  ])('answers Accept-Language %s in %s', async (header, locale, message) => {
    const res = await request('/Unknown3', { host: hosts.short, headers: { 'accept-language': header } });

    expect(res.status).toBe(404);
    expect(res.body).toContain(message);
    expect(res.headers['content-language']).toBe(locale);
  });

  it('does not redirect a key on the app host', async () => {
    seed({ key: 'AppHost' });

    const res = await request('/AppHost', { host: hosts.app });

    expect(res.status).toBe(404);
    expect(res.headers.location).toBeUndefined();
  });
});
