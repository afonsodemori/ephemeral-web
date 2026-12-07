import { describe, expect, it } from 'vitest';
import { utf8Prefix } from '../../server/utils/text-preview';
import { TEXT_PREVIEW_MAX_BYTES } from '../../shared/utils/files';

const bytes = (text: string) => new TextEncoder().encode(text);

describe('utf8Prefix', () => {
  it('is 100 KB by default', () => {
    expect(TEXT_PREVIEW_MAX_BYTES).toBe(100 * 1024);
    expect(utf8Prefix(bytes('a'.repeat(TEXT_PREVIEW_MAX_BYTES)))).toEqual({
      text: 'a'.repeat(TEXT_PREVIEW_MAX_BYTES),
      truncated: false,
    });
    expect(utf8Prefix(bytes('a'.repeat(TEXT_PREVIEW_MAX_BYTES + 1))).truncated).toBe(true);
  });

  it('returns a text under the cap whole', () => {
    expect(utf8Prefix(bytes('héllo 😀\n'), 64)).toEqual({ text: 'héllo 😀\n', truncated: false });
  });

  it('returns a text exactly at the cap whole', () => {
    expect(utf8Prefix(bytes('abcé'), 5)).toEqual({ text: 'abcé', truncated: false });
  });

  it.each([
    ['a 2-byte character', 'abé', 3, 'ab'],
    ['a 3-byte character', 'ab€x', 4, 'ab'],
    ['a 4-byte character', 'a😀x', 3, 'a'],
    ['a 4-byte character, one byte short', 'a😀x', 4, 'a'],
  ])('never cuts %s', (_, text, max, expected) => {
    expect(utf8Prefix(bytes(text), max)).toEqual({ text: expected, truncated: true });
  });

  it('keeps a character that ends at the cap', () => {
    expect(utf8Prefix(bytes('a😀x'), 5)).toEqual({ text: 'a😀', truncated: true });
  });

  it('drops a leading BOM', () => {
    expect(utf8Prefix(bytes('﻿hello'), 64)).toEqual({ text: 'hello', truncated: false });
    expect(utf8Prefix(bytes('﻿hello world'), 8)).toEqual({ text: 'hello', truncated: true });
  });

  it('returns an empty file as empty text', () => {
    expect(utf8Prefix(new Uint8Array(0), 64)).toEqual({ text: '', truncated: false });
  });
});
