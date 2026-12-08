import { describe, expect, it } from 'vitest';
import {
  CLOCK_GRACE_MS,
  CUSTOM_MIN_MS,
  customExpiryError,
  EXPIRY_PRESETS,
  ExpiryNotAllowedError,
  expiryPolicy,
  expiryRange,
  resolveExpiry,
} from '../../shared/utils/expiry';

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const now = new Date('2026-12-05T12:00:00.000Z');
const at = (ms: number) => new Date(now.getTime() + ms).toISOString();
const custom = (ms: number) => ({ expiry: 'custom' as const, expiresAt: at(ms) });

/** The code and params `resolveExpiry` refuses `input` with (#106). */
function refusal(input: Parameters<typeof resolveExpiry>[0], isAdmin: boolean) {
  try {
    resolveExpiry(input, isAdmin, now);
  } catch (error) {
    if (error instanceof ExpiryNotAllowedError) return { code: error.code, params: error.params };
    throw error;
  }
  throw new Error('resolveExpiry() accepted it');
}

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
    expect(refusal({ expiry }, false)).toEqual({ code: 'expiry_too_long', params: { maxMs: 7 * DAY_MS } });
  });

  it('gives an admin no expiry for never, and refuses it to a user', () => {
    expect(resolveExpiry({ expiry: 'never' }, true, now)).toBeNull();
    expect(refusal({ expiry: 'never' }, false)).toEqual({ code: 'expiry_never_not_allowed', params: undefined });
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

  it('allows no grace over the maximum, and says the range in milliseconds', () => {
    expect(refusal(custom(7 * DAY_MS + 1), false)).toEqual({
      code: 'expiry_out_of_range',
      params: { minMs: CUSTOM_MIN_MS, maxMs: 7 * DAY_MS },
    });
    expect(refusal(custom(366 * DAY_MS), true)).toEqual({
      code: 'expiry_out_of_range',
      params: { minMs: CUSTOM_MIN_MS, maxMs: 365 * DAY_MS },
    });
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

// The landing page's "from 10 minutes to 7 days", formatted in the page's language (#112).
describe('expiryRange', () => {
  it('spans a user’s shortest preset to their longest expiry', () => {
    expect(expiryRange(expiryPolicy(false))).toEqual({ minMs: 10 * MINUTE_MS, maxMs: 7 * DAY_MS });
  });
});

describe('customExpiryError', () => {
  it('accepts a time inside the role’s range, with no grace for the form', () => {
    expect(customExpiryError(new Date(at(DAY_MS)), expiryPolicy(false), now)).toBeNull();
    expect(customExpiryError(new Date(at(CUSTOM_MIN_MS - 1)), expiryPolicy(false), now)).not.toBeNull();
  });

  it('gives a code and the range, never English', () => {
    expect(customExpiryError(null, expiryPolicy(true), now)).toEqual({
      code: 'expiry_out_of_range',
      params: { minMs: CUSTOM_MIN_MS, maxMs: 365 * DAY_MS },
    });
  });
});
