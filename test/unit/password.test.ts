import { describe, expect, it } from 'vitest';
import { unlockSchema } from '../../shared/schemas/password';
import { generatePassword, PASSWORD_MAX } from '../../shared/utils/password';

describe('generatePassword', () => {
  it('makes xxxxxx-xxxxxx-xxxxxx passwords of a–z only', () => {
    const samples = Array.from({ length: 1000 }, generatePassword);

    for (const password of samples) expect(password).toMatch(/^[a-z]{6}-[a-z]{6}-[a-z]{6}$/);
    expect(new Set(samples).size).toBe(samples.length);
  });

  it('uses every letter', () => {
    const letters = new Set(Array.from({ length: 200 }, generatePassword).join('').replaceAll('-', ''));

    expect(letters.size).toBe(26);
  });
});

describe('unlock schema', () => {
  it('trims the password', () => {
    expect(unlockSchema.parse({ password: '  abc \n' })).toEqual({ password: 'abc' });
  });

  it.each([
    ['blank', ''],
    ['whitespace only', '  \n'],
    ['too long', 'a'.repeat(PASSWORD_MAX + 1)],
    ['not a string', 123],
  ])('rejects a password that is %s', (_, password) => {
    expect(unlockSchema.safeParse({ password }).success).toBe(false);
  });

  it('rejects a missing password', () => {
    expect(unlockSchema.safeParse({}).success).toBe(false);
  });

  it(`accepts ${PASSWORD_MAX} characters and a single one`, () => {
    expect(unlockSchema.safeParse({ password: 'a'.repeat(PASSWORD_MAX) }).success).toBe(true);
    expect(unlockSchema.safeParse({ password: '1' }).success).toBe(true);
  });
});
