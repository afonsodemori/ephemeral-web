import { describe, expect, it } from 'vitest';
import { AMBER_400, NEUTRAL_900 } from '../../scripts/icons';
import { path } from '../../shared/logo-mark';
import type { LocaleCode } from '../../shared/i18n/locales';
import { renderStatusPage, STATUS_PAGE_COLORS } from '../../server/utils/status-page';

describe('renderStatusPage', () => {
  const appUrl = 'https://ephemeral.example';

  it.each<[LocaleCode, string, string, string]>([
    ['en-US', "This link doesn't exist", 'This link has expired or was removed', 'Go to Ephemeral'],
    ['pt-BR', 'Este link não existe', 'Este link expirou ou foi removido', 'Ir para Ephemeral'],
    ['es-ES', 'Este enlace no existe', 'Este enlace ha caducado o se ha eliminado', 'Ir a Ephemeral'],
    ['fr-FR', 'Ce lien n’existe pas', 'Ce lien a expiré ou a été supprimé', 'Aller sur Ephemeral'],
    ['it-IT', 'Questo link non esiste', 'Questo link è scaduto o è stato rimosso', 'Vai su Ephemeral'],
    ['ca-ES', 'Aquest enllaç no existeix', 'Aquest enllaç ha caducat o s’ha eliminat', 'Ves a Ephemeral'],
    ['el-GR', 'Αυτός ο σύνδεσμος δεν υπάρχει', 'Αυτός ο σύνδεσμος έληξε ή αφαιρέθηκε', 'Μετάβαση στο Ephemeral'],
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
    const html = renderStatusPage({ status: 404, locale: 'en-US', appUrl: 'https://x.test/?a=1&b="2"' });

    expect(html).toContain('href="https://x.test/?a=1&amp;b=&quot;2&quot;"');
  });

  it('shows the mark and the wordmark', () => {
    const html = renderStatusPage({ status: 404, locale: 'en-US', appUrl });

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
    expect(renderStatusPage({ status: 410, locale: 'en-US', appUrl })).toContain('@media (prefers-color-scheme: dark)');
  });

  it('uses the brand colors of the static icons', () => {
    expect(STATUS_PAGE_COLORS.dark.primary).toBe(AMBER_400);
    expect(STATUS_PAGE_COLORS.dark.background).toBe(NEUTRAL_900);
    expect(STATUS_PAGE_COLORS.light.heading).toBe(NEUTRAL_900);
  });
});
