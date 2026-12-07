import { describe, expect, it } from 'vitest';
import { MAX_TIMEOUT_MS, msUntilExpiry } from '../../app/utils/expiry-timer';

// The view page's expiry timer (#100): how long until the page switches to "expired".

describe('msUntilExpiry', () => {
  const now = Date.parse('2026-12-07T12:00:00.000Z');

  it('counts the milliseconds until a future expiry', () => {
    expect(msUntilExpiry('2026-12-07T12:58:00.000Z', now)).toBe(58 * 60 * 1000);
  });

  it('answers 0 once the expiry has passed, or is now', () => {
    expect(msUntilExpiry('2026-12-07T11:59:59.000Z', now)).toBe(0);
    expect(msUntilExpiry('2026-12-07T12:00:00.000Z', now)).toBe(0);
  });

  it('answers null for an item that never expires', () => {
    expect(msUntilExpiry(null, now)).toBeNull();
  });

  it("answers null past setTimeout's maximum, which would fire at once", () => {
    expect(msUntilExpiry(new Date(now + MAX_TIMEOUT_MS).toISOString(), now)).toBe(MAX_TIMEOUT_MS);
    expect(msUntilExpiry(new Date(now + MAX_TIMEOUT_MS + 1000).toISOString(), now)).toBeNull();
    expect(msUntilExpiry(new Date(now + 365 * 24 * 60 * 60 * 1000).toISOString(), now)).toBeNull();
  });

  it('answers null for a date it cannot read', () => {
    expect(msUntilExpiry('not a date', now)).toBeNull();
  });
});
