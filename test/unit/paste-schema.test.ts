import { describe, expect, it } from 'vitest';
import { byteLength, PASTE_MAX_BYTES, pasteSchema } from '../../shared/schemas/paste';

const ok = (content: unknown) => pasteSchema.safeParse({ content }).success;

describe('paste schema', () => {
  it('counts UTF-8 bytes, not characters', () => {
    expect(byteLength('a')).toBe(1);
    expect(byteLength('é')).toBe(2);
    expect(byteLength('€')).toBe(3);
    expect(byteLength('😀')).toBe(4);
  });

  it.each([
    ['one character', 'x'],
    ['exactly 100 KB of ASCII', 'a'.repeat(PASTE_MAX_BYTES)],
    // 34 133 × 3 bytes + 1 = 102 400 bytes
    ['exactly 100 KB of multi-byte text', '€'.repeat(34_133) + 'a'],
  ])('accepts %s', (_, content) => {
    expect(ok(content)).toBe(true);
  });

  it('keeps surrounding whitespace', () => {
    expect(pasteSchema.parse({ content: '  x\n' })).toMatchObject({ content: '  x\n' });
  });

  // #102: the Markdown checkbox.
  it('takes an optional Markdown flag, a boolean only', () => {
    expect(pasteSchema.parse({ content: 'x' })).not.toHaveProperty('markdown');
    expect(pasteSchema.parse({ content: 'x', markdown: true })).toMatchObject({ markdown: true });
    expect(pasteSchema.parse({ content: 'x', markdown: false })).toMatchObject({ markdown: false });
    for (const markdown of ['true', 1, null]) {
      expect(pasteSchema.safeParse({ content: 'x', markdown }).success).toBe(false);
    }
  });

  it('expires in 1 week unless told otherwise', () => {
    expect(pasteSchema.parse({ content: 'x' })).toEqual({ content: 'x', expiry: '1w' });
  });

  it('accepts a custom expiry with a time', () => {
    const input = { content: 'x', expiry: 'custom', expiresAt: '2026-12-06T12:00:00+01:00' };
    expect(pasteSchema.parse(input)).toEqual(input);
  });

  it.each([
    ['an unknown choice', { expiry: '3d' }],
    ['custom without a time', { expiry: 'custom' }],
    ['custom with a malformed time', { expiry: 'custom', expiresAt: '2026-13-01' }],
  ])('rejects %s', (_, fields) => {
    expect(pasteSchema.safeParse({ content: 'x', ...fields }).success).toBe(false);
  });

  it.each([
    ['empty', ''],
    ['whitespace only', ' \n\t '],
    ['one byte over 100 KB', 'a'.repeat(PASTE_MAX_BYTES + 1)],
    // 51 201 characters, but 102 402 bytes
    ['under 100 K characters but over 100 KB', 'é'.repeat(51_201)],
    ['a non-string', 42],
    ['missing', undefined],
  ])('rejects %s', (_, content) => {
    expect(ok(content)).toBe(false);
  });

  // #106: messages are keys the form translates, the size cap a param of the message.
  it('says why with a message key', () => {
    expect(pasteSchema.safeParse({ content: ' \n' }).error?.issues[0]?.message).toBe('errors.paste_required');
    expect(pasteSchema.safeParse({ content: 'a'.repeat(PASTE_MAX_BYTES + 1) }).error?.issues[0]).toMatchObject({
      message: 'errors.paste_too_large',
      params: { maxBytes: PASTE_MAX_BYTES },
    });
  });

  describe('password', () => {
    it('is optional', () => {
      expect(pasteSchema.parse({ content: 'x' })).not.toHaveProperty('password');
    });

    it('is trimmed', () => {
      expect(pasteSchema.parse({ content: 'x', password: ' secret ' })).toMatchObject({ password: 'secret' });
    });

    it.each(['', '   ', 'a'.repeat(129)])('rejects %j', (password) => {
      expect(pasteSchema.safeParse({ content: 'x', password }).success).toBe(false);
    });
  });

  describe('customKey', () => {
    it('is optional', () => {
      expect(pasteSchema.parse({ content: 'x' })).not.toHaveProperty('customKey');
    });

    it('is trimmed', () => {
      expect(pasteSchema.parse({ content: 'x', customKey: ' my-paste ' })).toMatchObject({ customKey: 'my-paste' });
    });

    it.each(['', 'a.b', 'a b', 'a'.repeat(33)])('rejects %j', (customKey) => {
      expect(pasteSchema.safeParse({ content: 'x', customKey }).success).toBe(false);
    });
  });
});
