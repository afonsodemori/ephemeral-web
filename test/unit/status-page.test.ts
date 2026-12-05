import { describe, expect, it } from 'vitest';
import { AMBER_400, NEUTRAL_900 } from '../../scripts/icons';
import { path } from '../../shared/logo-mark';
import {
  pickStatusLocale,
  renderStatusPage,
  STATUS_PAGE_COLORS,
  type StatusLocale,
} from '../../server/utils/status-page';

describe('pickStatusLocale', () => {
  it.each<[string | undefined, StatusLocale]>([
    [undefined, 'en'],
    ['', 'en'],
    ['*', 'en'],
    ['de-DE', 'en'],
    ['garbage;;', 'en'],
    ['en-GB', 'en'],
    ['pt-BR,pt;q=0.9', 'pt-BR'],
    ['pt-PT', 'pt-BR'],
    ['es-MX', 'es-ES'],
    ['fr-CA,en;q=0.5', 'fr-FR'],
    ['FR', 'fr-FR'],
    ['it-CH', 'it-IT'],
    ['ca', 'ca-ES'],
    ['ca-ES-valencia,es;q=0.8', 'ca-ES'],
    ['de-DE,fr;q=0.8,en;q=0.5', 'fr-FR'],
    ['en;q=0.5,es;q=0.9', 'es-ES'],
    ['fr;q=0,es', 'es-ES'],
    ['fr;q=abc,it', 'it-IT'],
  ])('%j → %s', (header, locale) => {
    expect(pickStatusLocale(header)).toBe(locale);
  });
});

describe('renderStatusPage', () => {
  const appUrl = 'https://ephemeral.example';

  it.each<[StatusLocale, string, string, string]>([
    ['en', "This link doesn't exist", 'This link has expired or was removed', 'Go to Ephemeral'],
    ['pt-BR', 'Este link não existe', 'Este link expirou ou foi removido', 'Ir para Ephemeral'],
    ['es-ES', 'Este enlace no existe', 'Este enlace ha caducado o se ha eliminado', 'Ir a Ephemeral'],
    ['fr-FR', 'Ce lien n’existe pas', 'Ce lien a expiré ou a été supprimé', 'Aller sur Ephemeral'],
    ['it-IT', 'Questo link non esiste', 'Questo link è scaduto o è stato rimosso', 'Vai su Ephemeral'],
    ['ca-ES', 'Aquest enllaç no existeix', 'Aquest enllaç ha caducat o s’ha eliminat', 'Ves a Ephemeral'],
  ])('renders %s', (locale, notFound, gone, home) => {
    for (const [status, message] of [
      [404, notFound],
      [410, gone],
    ] as const) {
      const html = renderStatusPage({ status, locale, appUrl });

      expect(html).toContain(`<html lang="${locale}">`);
      expect(html).toContain(`<title>${message} · Ephemeral</title>`);
      expect(html).toContain(`<h1>${message}</h1>`);
      expect(html).toContain(`<a href="${appUrl}">${home}</a>`);
    }
  });

  it('escapes the app URL', () => {
    const html = renderStatusPage({ status: 404, locale: 'en', appUrl: 'https://x.test/?a=1&b="2"' });

    expect(html).toContain('href="https://x.test/?a=1&amp;b=&quot;2&quot;"');
  });

  it('shows the mark and the wordmark', () => {
    const html = renderStatusPage({ status: 404, locale: 'en', appUrl });

    expect(html).toContain(`d="${path}"`);
    expect(html).toContain('fill-rule="evenodd"');
    expect(html).toContain('fill="currentColor"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('<span>Ephemeral</span>');
    expect(html).not.toContain('<mask');
    expect(html).not.toContain('id=');
    expect(html).not.toContain('<script');
  });

  it('follows the device color mode', () => {
    expect(renderStatusPage({ status: 410, locale: 'en', appUrl })).toContain('@media (prefers-color-scheme: dark)');
  });

  it('uses the brand colors of the static icons', () => {
    expect(STATUS_PAGE_COLORS.dark.primary).toBe(AMBER_400);
    expect(STATUS_PAGE_COLORS.dark.background).toBe(NEUTRAL_900);
    expect(STATUS_PAGE_COLORS.light.heading).toBe(NEUTRAL_900);
  });
});
