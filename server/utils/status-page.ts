// The short host's 404/410 page (docs/specs/branding.md, "Short-host status pages").
// Pure, with relative imports only, so unit tests can import it. Request handling: ./short-links.ts.

import { path, pixels, viewBox } from '../../shared/logo-mark';

export type StatusLocale = 'en' | 'pt-BR' | 'es-ES' | 'fr-FR' | 'it-IT' | 'ca-ES';

/** One variant per language, matched on the primary subtag. */
const LOCALE_BY_LANGUAGE: Record<string, StatusLocale> = {
  en: 'en',
  pt: 'pt-BR',
  es: 'es-ES',
  fr: 'fr-FR',
  it: 'it-IT',
  ca: 'ca-ES',
};

const MESSAGES: Record<StatusLocale, { 404: string; 410: string; home: string }> = {
  en: { 404: "This link doesn't exist", 410: 'This link has expired or was removed', home: 'Go to Ephemeral' },
  'pt-BR': { 404: 'Este link não existe', 410: 'Este link expirou ou foi removido', home: 'Ir para Ephemeral' },
  'es-ES': { 404: 'Este enlace no existe', 410: 'Este enlace ha caducado o se ha eliminado', home: 'Ir a Ephemeral' },
  'fr-FR': { 404: 'Ce lien n’existe pas', 410: 'Ce lien a expiré ou a été supprimé', home: 'Aller sur Ephemeral' },
  'it-IT': { 404: 'Questo link non esiste', 410: 'Questo link è scaduto o è stato rimosso', home: 'Vai su Ephemeral' },
  'ca-ES': {
    404: 'Aquest enllaç no existeix',
    410: 'Aquest enllaç ha caducat o s’ha eliminat',
    home: 'Ves a Ephemeral',
  },
};

/**
 * The page's colors: the fixed brand, like the static icons, so they don't follow app.config.ts.
 * They match the app's Nuxt UI tokens (--ui-bg, --ui-text, --ui-text-highlighted, --ui-primary)
 * as Tailwind v4 colors clipped to sRGB. A unit test locks them to scripts/icons.ts.
 */
export const STATUS_PAGE_COLORS = {
  light: { background: '#ffffff', text: '#404040', heading: '#171717', primary: '#bb4d00' },
  dark: { background: '#171717', text: '#e5e5e5', heading: '#ffffff', primary: '#ffb900' },
} as const;

/**
 * Picks the page's locale from an `Accept-Language` header: the supported language with the
 * highest q-value, the header's order breaking ties. `q=0` entries and `*` are skipped. English otherwise.
 */
export function pickStatusLocale(acceptLanguage: string | undefined): StatusLocale {
  if (!acceptLanguage) return 'en';

  const ranges = acceptLanguage
    .split(',')
    .map((part, index) => {
      const [tag = '', ...params] = part.trim().split(';');
      const qParam = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
      const q = qParam === undefined ? 1 : Number(qParam.slice(2));
      const locale = LOCALE_BY_LANGUAGE[tag.trim().split('-')[0]!.toLowerCase()];
      return { locale, q, index };
    })
    .filter((r) => r.locale !== undefined && Number.isFinite(r.q) && r.q > 0)
    .sort((a, b) => b.q - a.q || a.index - b.index);

  return ranges[0]?.locale ?? 'en';
}

/** For text content: `'` and `"` stay as typed, so "doesn't" reads the same in the HTML source. */
function escapeText(value: string): string {
  return value.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
}

/** For a double-quoted attribute value. */
function escapeAttribute(value: string): string {
  return escapeText(value).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** The mark from shared/logo-mark.ts, like AppLogo with the wordmark: hidden, the text names it. */
function logoSvg(): string {
  const rects = pixels
    .map((p) => `<rect x="${p.x}" y="${p.y}" width="${p.size}" height="${p.size}" opacity="${p.opacity}"/>`)
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="40" height="40" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="${path}"/>${rects}</svg>`;
}

/** The whole self-contained page: no app layout, no script, no session. */
export function renderStatusPage(opts: { status: 404 | 410; locale: StatusLocale; appUrl: string }): string {
  const messages = MESSAGES[opts.locale];
  const message = escapeText(messages[opts.status]);
  const { light, dark } = STATUS_PAGE_COLORS;

  return `<!DOCTYPE html>
<html lang="${opts.locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="color-scheme" content="light dark">
<title>${message} · Ephemeral</title>
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<style>
:root { color-scheme: light dark; --bg: ${light.background}; --text: ${light.text}; --heading: ${light.heading}; --primary: ${light.primary}; }
@media (prefers-color-scheme: dark) {
  :root { --bg: ${dark.background}; --text: ${dark.text}; --heading: ${dark.heading}; --primary: ${dark.primary}; }
}
body { font-family: ui-sans-serif, system-ui, sans-serif; display: grid; place-items: center; min-height: 100vh; margin: 0; color: var(--text); background: var(--bg); }
main { text-align: center; padding: 1rem; }
.brand { display: inline-flex; align-items: center; gap: 0.5rem; margin: 0; color: var(--primary); font-size: 1.5rem; font-weight: 600; }
.brand svg { flex-shrink: 0; }
h1 { color: var(--heading); font-size: 1.25rem; font-weight: 600; }
a { color: var(--primary); }
</style>
</head>
<body>
<main>
<p class="brand">${logoSvg()}<span>Ephemeral</span></p>
<h1>${message}</h1>
<p><a href="${escapeAttribute(opts.appUrl)}">${escapeText(messages.home)}</a></p>
</main>
</body>
</html>
`;
}
