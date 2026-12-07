// Durations in words, in a language (docs/specs/i18n.md): "10 minutes", "7 jours", "1 έτος".
// Intl's own data gives each language its plural forms, so the message files hold none.
// Pure module: the expiry select formats the presets with it, error messages their `…Ms` params.

export type DurationUnit = 'minute' | 'hour' | 'day' | 'week' | 'month' | 'year';

export interface Duration {
  value: number;
  unit: DurationUnit;
}

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
/** A fixed year, as the expiry presets count it. */
const YEAR_MS = 365 * DAY_MS;

/** A duration in `locale`'s words, with the unit spelled out ("2 weeks", "2 semanas"). */
export function formatDuration({ value, unit }: Duration, locale: string): string {
  return new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'long' }).format(value);
}

/**
 * Milliseconds in words, in the largest unit that fits whole: years (of 365 days), days (more than
 * one: a day or less reads in hours, "24 hours"), hours, else minutes (rounded). "30 minutes",
 * "24 hours", "7 days", "1 year". For error messages' `…Ms` params (shared/utils/error-codes.ts).
 */
export function formatDurationMs(ms: number, locale: string): string {
  if (ms >= YEAR_MS && ms % YEAR_MS === 0) return formatDuration({ value: ms / YEAR_MS, unit: 'year' }, locale);
  if (ms > DAY_MS && ms % DAY_MS === 0) return formatDuration({ value: ms / DAY_MS, unit: 'day' }, locale);
  if (ms >= HOUR_MS && ms % HOUR_MS === 0) return formatDuration({ value: ms / HOUR_MS, unit: 'hour' }, locale);
  return formatDuration({ value: Math.round(ms / MINUTE_MS), unit: 'minute' }, locale);
}
