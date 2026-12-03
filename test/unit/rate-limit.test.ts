import { describe, expect, it } from 'vitest';
import { createRateLimiter } from '../../server/utils/rate-limit';

describe('createRateLimiter', () => {
  it('allows `limit` hits per window, then refuses', () => {
    const limiter = createRateLimiter({ limit: 3, windowMs: 1000 });

    expect([1, 2, 3, 4].map(() => limiter.hit('a', 0))).toEqual([true, true, true, false]);
  });

  it('opens a new window once the old one ends', () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 1000 });

    expect(limiter.hit('a', 0)).toBe(true);
    expect(limiter.hit('a', 999)).toBe(false);
    expect(limiter.hit('a', 1000)).toBe(true);
  });

  it('counts each key separately', () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 1000 });

    expect(limiter.hit('a', 0)).toBe(true);
    expect(limiter.hit('b', 0)).toBe(true);
    expect(limiter.hit('a', 0)).toBe(false);
  });

  it('sweeps expired windows past maxKeys without losing live ones', () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 1000, maxKeys: 2 });

    limiter.hit('old', 0);
    limiter.hit('live', 500);
    // Sweeps 'old' (expired); 'live' keeps its count.
    expect(limiter.hit('new', 1200)).toBe(true);
    expect(limiter.hit('live', 1200)).toBe(false);
  });
});
