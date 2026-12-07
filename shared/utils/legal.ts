// Facts the Terms of Use and the Privacy Policy rely on. Change them here, then update all 7
// versions of both (app/legal/<code>/) and bump `lastUpdated`, in the same commit.
export const legal = {
  operator: 'Afonso de Mori Ayres da Silva',
  /** ISO 3166-1 region code: each version names it in its own language (legalCountry()). */
  countryCode: 'ES',
  privacyEmail: 'ephemeral-privacy@afonso.dev',
  abuseEmail: 'ephemeral-abuse@afonso.dev',
  maxExpiryDays: 7,
  reportRetentionDays: 90,
  logRetentionDays: 30,
  backupRetentionDays: 30,
  /** ISO 8601 date, shown as "Last updated" in the page's language. */
  lastUpdated: '2026-12-07',
} as const;

/** The operator's country in `locale`'s words: "Spain", "Espagne", "Ισπανία". */
export function legalCountry(locale: string): string {
  return new Intl.DisplayNames(locale, { type: 'region' }).of(legal.countryCode) ?? legal.countryCode;
}

/** `lastUpdated` as a long date in `locale` ("December 7, 2026"). A calendar date: never shifted by a time zone. */
export function legalLastUpdated(locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(
    new Date(`${legal.lastUpdated}T00:00:00Z`),
  );
}
