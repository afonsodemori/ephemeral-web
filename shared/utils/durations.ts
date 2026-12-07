// Durations in words, in a language (docs/specs/i18n.md): "10 minutes", "7 jours", "1 έτος".
// Intl's own data gives each language its plural forms, so the message files hold none.
// Pure module: the expiry select formats the presets with it, formatMaxDuration() its maximum.

export type DurationUnit = 'minute' | 'hour' | 'day' | 'week' | 'month' | 'year';

export interface Duration {
  value: number;
  unit: DurationUnit;
}

/** A duration in `locale`'s words, with the unit spelled out ("2 weeks", "2 semanas"). */
export function formatDuration({ value, unit }: Duration, locale: string): string {
  return new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'long' }).format(value);
}
