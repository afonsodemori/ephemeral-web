import { describe, expect, it } from 'vitest';
import { ifRangeMatches, parseRange } from '../../server/utils/http-range';

const SIZE = 1000;

describe('parseRange', () => {
  it.each([
    ['bytes=0-99', { start: 0, end: 99 }],
    ['bytes=100-', { start: 100, end: 999 }],
    ['bytes=-50', { start: 950, end: 999 }],
    ['bytes=0-0', { start: 0, end: 0 }],
    ['bytes=999-999', { start: 999, end: 999 }],
    ['bytes=0-', { start: 0, end: 999 }],
  ])('%s → %j', (header, range) => {
    expect(parseRange(header, SIZE)).toEqual(range);
  });

  it('clamps an end past the size to the last byte', () => {
    expect(parseRange('bytes=900-5000', SIZE)).toEqual({ start: 900, end: 999 });
    expect(parseRange('bytes=0-99999999999999999999', SIZE)).toEqual({ start: 0, end: 999 });
  });

  it('gives the whole file for a suffix larger than the size', () => {
    expect(parseRange('bytes=-5000', SIZE)).toEqual({ start: 0, end: 999 });
    expect(parseRange('bytes=-1000', SIZE)).toEqual({ start: 0, end: 999 });
  });

  it('ignores a start after the end (null: the whole file)', () => {
    expect(parseRange('bytes=100-99', SIZE)).toBeNull();
    // Invalid before it's unsatisfiable.
    expect(parseRange('bytes=5000-4000', SIZE)).toBeNull();
  });

  it.each([
    ['bytes=1000-', SIZE],
    ['bytes=1000-2000', SIZE],
    ['bytes=999999999-', SIZE],
    ['bytes=-0', SIZE],
    ['bytes=0-', 0],
    ['bytes=-10', 0],
  ])('%s is unsatisfiable for %i bytes', (header, size) => {
    expect(parseRange(header, size)).toBe('unsatisfiable');
  });

  it.each([
    ['several ranges', 'bytes=0-1,5-6'],
    ['a trailing comma', 'bytes=0-1,'],
    ['another unit', 'items=0-1'],
    ['no unit', '0-1'],
    ['a lone dash', 'bytes=-'],
    ['no dash', 'bytes=10'],
    ['a negative start', 'bytes=-5-10'],
    ['letters', 'bytes=a-b'],
    ['a fraction', 'bytes=1.5-2'],
    ['an empty header', ''],
    ['only whitespace', '   '],
    ['no header', undefined],
  ])('ignores %s', (_, header) => {
    expect(parseRange(header, SIZE)).toBeNull();
  });

  it('tolerates whitespace and any case in the unit', () => {
    expect(parseRange('  bytes=0-9  ', SIZE)).toEqual({ start: 0, end: 9 });
    expect(parseRange('bytes = 0 - 9', SIZE)).toEqual({ start: 0, end: 9 });
    expect(parseRange('Bytes=-5', SIZE)).toEqual({ start: 995, end: 999 });
  });
});

describe('ifRangeMatches', () => {
  const lastModified = 'Sun, 06 Dec 2026 12:00:00 GMT';

  it('allows the range without an If-Range', () => {
    expect(ifRangeMatches(undefined, lastModified)).toBe(true);
  });

  it('allows the range when If-Range is exactly Last-Modified', () => {
    expect(ifRangeMatches(lastModified, lastModified)).toBe(true);
    expect(ifRangeMatches(` ${lastModified} `, lastModified)).toBe(true);
  });

  it.each([
    ['another date', 'Sat, 05 Dec 2026 12:00:00 GMT'],
    ['an entity tag (no ETag is sent)', '"abc123"'],
    ['a weak entity tag', 'W/"abc123"'],
    ['an empty value', ''],
  ])('refuses %s', (_, ifRange) => {
    expect(ifRangeMatches(ifRange, lastModified)).toBe(false);
  });
});
