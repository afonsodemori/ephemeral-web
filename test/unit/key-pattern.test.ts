import { describe, expect, it } from 'vitest';
import { isValidKey } from '../../shared/utils/keys';
import { generateKey } from '../../server/utils/keys';

describe('isValidKey', () => {
  it.each(['a', 'x', 'my-link', 'a_b', 'docs_2024', '-_-', 'a'.repeat(32), 'abc1234', 'AbC12345'])(
    'accepts %s',
    (key) => {
      expect(isValidKey(key)).toBe(true);
    },
  );

  it('accepts generated keys', () => {
    for (let i = 0; i < 100; i++) {
      expect(isValidKey(generateKey(7))).toBe(true);
      expect(isValidKey(generateKey(8))).toBe(true);
    }
  });

  it.each([
    ['empty', ''],
    ['33 chars', 'a'.repeat(33)],
    ['a dot', 'a.b'],
    ['a slash', 'a/b'],
    ['a space', 'a b'],
    ['non-ASCII', 'ção'],
    ['percent-encoding', '%41'],
    ['a trailing newline', 'abc\n'],
  ])('rejects %s', (_, key) => {
    expect(isValidKey(key)).toBe(false);
  });
});
