// The short host's 404/410 page (docs/specs/branding.md, "Short-host status pages").
// Pure, with relative imports only, so unit tests can import it. Request handling: ./short-links.ts.
// Its languages are the app's (shared/i18n/locales.ts), picked from Accept-Language only:
// the app host's `lang` cookie never reaches the short host.

import { path, pixels, viewBox } from '../../shared/logo-mark';
import type { LocaleCode } from '../../shared/i18n/locales';
import caES from '../../i18n/locales/ca-ES.json';
import elGR from '../../i18n/locales/el-GR.json';
import enUS from '../../i18n/locales/en-US.json';
import esES from '../../i18n/locales/es-ES.json';
import frFR from '../../i18n/locales/fr-FR.json';
import itIT from '../../i18n/locales/it-IT.json';
import ptBR from '../../i18n/locales/pt-BR.json';

/**
 * The page's strings: `statusPage.*` from the app's message files (docs/specs/i18n.md), read raw,
 * without vue-i18n, so they hold no message syntax (a unit test checks it).
 */
const MESSAGES: Record<LocaleCode, { notFound: string; gone: string; home: string }> = {
  'en-US': enUS.statusPage,
  'es-ES': esES.statusPage,
  'pt-BR': ptBR.statusPage,
  'it-IT': itIT.statusPage,
  'fr-FR': frFR.statusPage,
  'ca-ES': caES.statusPage,
  'el-GR': elGR.statusPage,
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
export function renderStatusPage(opts: { status: 404 | 410; locale: LocaleCode; appUrl: string }): string {
  const messages = MESSAGES[opts.locale];
  const message = escapeText(opts.status === 404 ? messages.notFound : messages.gone);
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
