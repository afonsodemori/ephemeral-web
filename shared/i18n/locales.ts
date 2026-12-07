// The languages the app host and the short host's status page speak (docs/specs/i18n.md).
// One list for both: nuxt.config.ts builds the i18n module's locales from it, and
// server/utils/status-page.ts picks from it. Pure, with relative imports only (none today),
// so nuxt.config.ts and unit tests can import it.

/**
 * Each locale: its BCP 47 code (also the message file's name, `i18n/locales/<code>.json`) and
 * its name in its own language (the footer's language select). One locale per primary language
 * subtag. Nuxt UI picks its own matching locale from the code (`pt-BR` → `pt_br`, `el-GR` → `el`).
 */
export const LOCALES = [
  { code: 'en-US', name: 'English' },
  { code: 'es-ES', name: 'Español' },
  { code: 'pt-BR', name: 'Português (Brasil)' },
  { code: 'it-IT', name: 'Italiano' },
  { code: 'fr-FR', name: 'Français' },
  { code: 'ca-ES', name: 'Català' },
  { code: 'el-GR', name: 'Ελληνικά' },
] as const;

export type LocaleCode = (typeof LOCALES)[number]['code'];

/** The default and the fallback, for the app host and the status page. */
export const DEFAULT_LOCALE: LocaleCode = 'en-US';

export function isLocale(value: unknown): value is LocaleCode {
  return LOCALES.some((locale) => locale.code === value);
}

/** Primary language subtag (`pt`) → the locale that serves it (`pt-BR`). */
const LOCALE_BY_LANGUAGE: ReadonlyMap<string, LocaleCode> = new Map(
  LOCALES.map((locale) => [locale.code.split('-')[0]!.toLowerCase(), locale.code]),
);

/**
 * Picks a locale from an `Accept-Language` header: the supported language with the highest
 * q-value, the header's order breaking ties, matched on the primary subtag (`pt-PT` → pt-BR).
 * `q=0` entries and `*` are skipped. English otherwise.
 */
export function pickLocale(acceptLanguage: string | undefined): LocaleCode {
  if (!acceptLanguage) return DEFAULT_LOCALE;

  const ranges = acceptLanguage
    .split(',')
    .map((part, index) => {
      const [tag = '', ...params] = part.trim().split(';');
      const qParam = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
      const q = qParam === undefined ? 1 : Number(qParam.slice(2));
      const locale = LOCALE_BY_LANGUAGE.get(tag.trim().split('-')[0]!.toLowerCase());
      return { locale, q, index };
    })
    .filter((r) => r.locale !== undefined && Number.isFinite(r.q) && r.q > 0)
    .sort((a, b) => b.q - a.q || a.index - b.index);

  return ranges[0]?.locale ?? DEFAULT_LOCALE;
}
