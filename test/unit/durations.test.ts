import { describe, expect, it } from 'vitest';
import { LOCALES } from '../../shared/i18n/locales';
import { formatDuration, type DurationUnit } from '../../shared/utils/durations';
import { EXPIRY_PRESETS } from '../../shared/utils/expiry';

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;
/** Fixed lengths, as the presets count them: a month is 30 days, a year 365. */
const UNIT_MS: Record<DurationUnit, number> = {
  minute: MINUTE_MS,
  hour: 60 * MINUTE_MS,
  day: DAY_MS,
  week: 7 * DAY_MS,
  month: 30 * DAY_MS,
  year: 365 * DAY_MS,
};

/** Intl separates with no-break spaces in some languages (French): compared as plain spaces. */
const plain = (text: string) => text.replace(/[\u00a0\u202f]/g, ' ');

const timed = EXPIRY_PRESETS.flatMap((preset) => (preset.duration === null ? [] : [preset]));

describe('expiry presets', () => {
  it.each(timed)('$id shows what it lasts', ({ ms, duration }) => {
    expect(duration.value * UNIT_MS[duration.unit]).toBe(ms);
  });

  it('has a duration for every preset but "never"', () => {
    expect(EXPIRY_PRESETS.filter((preset) => preset.duration === null).map((preset) => preset.id)).toEqual(['never']);
  });
});

describe('formatDuration', () => {
  // Intl's words in the browser and in Node: no plural forms in the message files.
  it.each(LOCALES.map(({ code }) => code))('formats every preset in %s', (locale) => {
    for (const { id, duration } of timed) {
      const text = formatDuration(duration, locale);
      expect(text, id).toMatch(new RegExp(`^${duration.value}\\D`));
      expect(text.length, id).toBeGreaterThan(String(duration.value).length + 1);
    }
  });

  it.each<[string, number, DurationUnit, string]>([
    ['en-US', 10, 'minute', '10 minutes'],
    ['en-US', 1, 'hour', '1 hour'],
    ['en-US', 1, 'week', '1 week'],
    ['en-US', 2, 'week', '2 weeks'],
    ['en-US', 1, 'month', '1 month'],
    ['en-US', 1, 'year', '1 year'],
    ['es-ES', 10, 'minute', '10 minutos'],
    ['pt-BR', 1, 'day', '1 dia'],
    ['it-IT', 2, 'week', '2 settimane'],
    ['fr-FR', 7, 'day', '7 jours'],
    ['ca-ES', 1, 'month', '1 mes'],
    ['el-GR', 1, 'hour', '1 ώρα'],
  ])('%s: %i %s → %s', (locale, value, unit, expected) => {
    expect(plain(formatDuration({ value, unit }, locale))).toBe(expected);
  });
});
