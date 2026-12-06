import { describe, expect, it } from 'vitest';
import { fileSchema } from '../../shared/schemas/file';
import { FILE_ACCEPT, MAX_FILE_BYTES, formatBytes } from '../../shared/utils/files';

describe('formatBytes', () => {
  it.each([
    [0, '0 B'],
    [1023, '1023 B'],
    [1024, '1 KB'],
    [1536, '1.5 KB'],
    [100 * 1024, '100 KB'],
    [20 * 1024 * 1024, '20 MB'],
    [2.25 * 1024 ** 3, '2.3 GB'],
  ])('%i bytes → %s', (bytes, expected) => {
    expect(formatBytes(bytes)).toBe(expected);
  });
});

describe('accepted types', () => {
  it('caps files at 20 MB and never accepts SVG', () => {
    expect(MAX_FILE_BYTES).toBe(20 * 1024 * 1024);
    expect(FILE_ACCEPT).toBe('image/jpeg,image/png,image/gif,image/webp,image/avif');
  });
});

describe('fileSchema', () => {
  const valid = { name: 'photo.png', size: 1234 };

  it('accepts a name and a size, and defaults the expiry', () => {
    expect(fileSchema.parse(valid)).toEqual({ ...valid, expiry: '1w' });
  });

  it('trims the name and drops unknown fields (password until #76)', () => {
    expect(fileSchema.parse({ ...valid, name: '  photo.png ', password: 'secret123' })).toEqual({
      ...valid,
      expiry: '1w',
    });
  });

  it.each([
    ['an empty name', { ...valid, name: '  ' }],
    ['a name over 255 characters', { ...valid, name: 'a'.repeat(256) }],
    ['an empty file', { ...valid, size: 0 }],
    ['a fractional size', { ...valid, size: 1.5 }],
    ['a size over 20 MB', { ...valid, size: MAX_FILE_BYTES + 1 }],
    ['a size as a string', { ...valid, size: '1234' }],
    ['a custom expiry without a date', { ...valid, expiry: 'custom' }],
  ])('rejects %s', (_, input) => {
    expect(fileSchema.safeParse(input).success).toBe(false);
  });
});
