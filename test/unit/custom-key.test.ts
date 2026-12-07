import { describe, expect, it } from 'vitest';
import { customKeyError, customKeyMinLength } from '../../shared/utils/keys';

describe('customKeyError', () => {
  it.each(['my-talk', 'my-talk_2', 'ABCdef', 'a'.repeat(32)])('lets a user choose %s', (key) => {
    expect(customKeyError(key, false)).toBeNull();
  });

  it.each(['a', 'abcde'])('requires at least 6 characters from a user: %s', (key) => {
    expect(customKeyError(key, false)).toEqual({ code: 'custom_key_too_short', params: { min: 6 } });
  });

  it.each(['a', 'x1', '-'])('lets an admin choose %s', (key) => {
    expect(customKeyError(key, true)).toBeNull();
  });

  it.each([
    ['33 chars', 'a'.repeat(33)],
    ['a dot', 'abc.def'],
    ['a space', 'abc def'],
    ['a slash', 'abc/def'],
    ['non-ASCII', 'abcdeé'],
    ['empty', ''],
  ])('rejects %s for any role', (_, key) => {
    expect(customKeyError(key, false)).toEqual({ code: 'custom_key_chars', params: { max: 32 } });
    expect(customKeyError(key, true)).toEqual({ code: 'custom_key_chars', params: { max: 32 } });
  });

  it('minimum length follows the role', () => {
    expect(customKeyMinLength(false)).toBe(6);
    expect(customKeyMinLength(true)).toBe(1);
  });
});
