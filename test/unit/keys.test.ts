import { describe, expect, it } from 'vitest';
import { generateKey } from '../../server/utils/keys';

const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

describe('generateKey', () => {
  it('returns 7 base62 chars by default', () => {
    for (let i = 0; i < 1000; i++) {
      expect(generateKey()).toMatch(/^[0-9A-Za-z]{7}$/);
    }
  });

  it('returns the requested length', () => {
    expect(generateKey(8)).toMatch(/^[0-9A-Za-z]{8}$/);
  });

  it('spreads characters evenly over the alphabet', () => {
    const counts = new Map<string, number>();
    const keys = 20_000;
    for (let i = 0; i < keys; i++) {
      for (const char of generateKey()) counts.set(char, (counts.get(char) ?? 0) + 1);
    }

    // 140k chars, ~2258 per char. ±15% is far outside random noise (~2%),
    // but a modulo bias (+33% on the first chars) would fail it.
    const mean = (keys * 7) / ALPHABET.length;
    expect([...counts.keys()].sort().join('')).toBe([...ALPHABET].sort().join(''));
    for (const [char, count] of counts) {
      expect(Math.abs(count - mean) / mean, char).toBeLessThan(0.15);
    }
  });
});
