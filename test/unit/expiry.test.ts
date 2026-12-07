import { describe, expect, it } from 'vitest';
import {
  CLOCK_GRACE_MS,
  CUSTOM_MIN_MS,
  EXPIRY_PRESETS,
  ExpiryNotAllowedError,
  expiryPolicy,
  formatMaxDuration,
  resolveExpiry,
} from '../../shared/utils/expiry';

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const now = new Date('2026-12-05T12:00:00.000Z');
const at = (ms: number) => new Date(now.getTime() + ms).toISOString();
const custom = (ms: number) => ({ expiry: 'custom' as const, expiresAt: at(ms) });

describe('resolveExpiry', () => {
  it.each([
    ['10m', 10 * MINUTE_MS],
    ['1h', 60 * MINUTE_MS],
    ['1d', DAY_MS],
    ['1w', 7 * DAY_MS],
  ] as const)('gives anyone %s', (expiry, ms) => {
    expect(resolveExpiry({ expiry }, false, now)).toEqual(new Date(now.getTime() + ms));
    expect(resolveExpiry({ expiry }, true, now)).toEqual(new Date(now.getTime() + ms));
  });

  it.each([
    ['2w', 14 * DAY_MS],
    ['1mo', 30 * DAY_MS],
    ['1y', 365 * DAY_MS],
  ] as const)('gives an admin %s, and refuses it to a user', (expiry, ms) => {
    expect(resolveExpiry({ expiry }, true, now)).toEqual(new Date(now.getTime() + ms));
    expect(() => resolveExpiry({ expiry }, false, now)).toThrow(ExpiryNotAllowedError);
  });

  it('gives an admin no expiry for never, and refuses it to a user', () => {
    expect(resolveExpiry({ expiry: 'never' }, true, now)).toBeNull();
    expect(() => resolveExpiry({ expiry: 'never' }, false, now)).toThrow('Permanent content is not allowed.');
  });

  it('accepts a custom time inside the range', () => {
    expect(resolveExpiry(custom(DAY_MS), false, now)).toEqual(new Date(now.getTime() + DAY_MS));
    expect(resolveExpiry(custom(7 * DAY_MS), false, now)).toEqual(new Date(now.getTime() + 7 * DAY_MS));
    expect(resolveExpiry(custom(365 * DAY_MS), true, now)).toEqual(new Date(now.getTime() + 365 * DAY_MS));
  });

  it('allows the clock grace under the minimum, not beyond it', () => {
    expect(resolveExpiry(custom(CUSTOM_MIN_MS - CLOCK_GRACE_MS), false, now)).not.toBeNull();
    expect(() => resolveExpiry(custom(CUSTOM_MIN_MS - CLOCK_GRACE_MS - 1), false, now)).toThrow(ExpiryNotAllowedError);
    expect(() => resolveExpiry(custom(CUSTOM_MIN_MS - CLOCK_GRACE_MS - 1), true, now)).toThrow(ExpiryNotAllowedError);
  });

  it('allows no grace over the maximum', () => {
    expect(() => resolveExpiry(custom(7 * DAY_MS + 1), false, now)).toThrow(
      'Choose a time between 30 minutes and 7 days from now.',
    );
    expect(() => resolveExpiry(custom(366 * DAY_MS), true, now)).toThrow(
      'Choose a time between 30 minutes and 1 year from now.',
    );
  });

  it.each([
    ['missing', undefined],
    ['in the past', at(-DAY_MS)],
    ['not a date', 'soon'],
  ])('refuses a custom time that is %s', (_, expiresAt) => {
    expect(() => resolveExpiry({ expiry: 'custom', expiresAt }, true, now)).toThrow(ExpiryNotAllowedError);
  });
});

describe('expiryPolicy', () => {
  it('lets users pick up to a week and never "never"', () => {
    const policy = expiryPolicy(false);
    expect([...policy.presets]).toEqual(['10m', '1h', '1d', '1w']);
    expect(policy.allowNever).toBe(false);
    expect(policy.customMaxMs).toBe(7 * DAY_MS);
  });

  it('lets admins pick every preset, never and up to a year', () => {
    const policy = expiryPolicy(true);
    expect([...policy.presets]).toEqual(EXPIRY_PRESETS.filter((p) => p.ms !== null).map((p) => p.id));
    expect(policy.allowNever).toBe(true);
    expect(policy.customMaxMs).toBe(365 * DAY_MS);
  });
});

describe('formatMaxDuration', () => {
  it.each([
    [7 * DAY_MS, 'en-US', '7 days'],
    [365 * DAY_MS, 'en-US', '1 year'],
    [DAY_MS, 'en-US', '1 day'],
    [7 * DAY_MS, 'fr-FR', '7 jours'],
    [365 * DAY_MS, 'fr-FR', '1 an'],
    [7 * DAY_MS, 'es-ES', '7 días'],
  ])('%i ms in %s → %s', (ms, locale, expected) => {
    // French separates with a no-break space: compared as a plain one.
    expect(formatMaxDuration(ms, locale).replace(/\u00a0/g, ' ')).toBe(expected);
  });
});
