import { describe, expect, it } from 'vitest';
import { checkChunk, parseByteCount } from '../../server/utils/upload-chunks';

describe('parseByteCount', () => {
  it.each([
    ['0', 0],
    ['65536', 65536],
    ['007', 7],
    [String(Number.MAX_SAFE_INTEGER), Number.MAX_SAFE_INTEGER],
  ])('reads %s', (header, value) => {
    expect(parseByteCount(header)).toBe(value);
  });

  it('answers undefined for a missing header', () => {
    expect(parseByteCount(undefined)).toBeUndefined();
  });

  it.each(['', ' 1', '1 ', '-1', '1.5', '1e3', '0x10', 'abc', '9007199254740993', '12345678901234567'])(
    'refuses %j',
    (header) => {
      expect(parseByteCount(header)).toBeNull();
    },
  );
});

describe('checkChunk', () => {
  const base = { offset: 100, length: 50, current: 100, declared: 1000, chunkSize: 64 };

  it('accepts a chunk at the current offset, within the chunk size and the declared size', () => {
    expect(checkChunk(base)).toBeNull();
    expect(checkChunk({ ...base, length: 64 })).toBeNull();
    expect(checkChunk({ ...base, offset: 950, current: 950 })).toBeNull();
  });

  it('accepts an empty chunk, at the end too', () => {
    expect(checkChunk({ ...base, length: 0 })).toBeNull();
    expect(checkChunk({ ...base, offset: 1000, current: 1000, length: 0 })).toBeNull();
  });

  it('refuses a chunk larger than the chunk size with 413', () => {
    expect(checkChunk({ ...base, length: 65 })).toEqual({ status: 413, code: 'chunk_too_large' });
  });

  it('refuses a wrong offset with 409 and the offset to continue from', () => {
    expect(checkChunk({ ...base, offset: 90 })).toEqual({ status: 409, code: 'chunk_offset_mismatch', offset: 100 });
    expect(checkChunk({ ...base, offset: 150 })).toMatchObject({ status: 409, offset: 100 });
  });

  it('refuses a chunk past the declared size with 400', () => {
    expect(checkChunk({ ...base, offset: 951, current: 951 })).toEqual({
      status: 400,
      code: 'chunk_past_declared_size',
    });
    expect(checkChunk({ ...base, offset: 950, current: 950, length: 51 })).toMatchObject({ status: 400 });
  });

  it('checks the chunk size first, then the offset', () => {
    expect(checkChunk({ ...base, offset: 0, length: 65 })).toMatchObject({ status: 413 });
    expect(checkChunk({ ...base, offset: 990, length: 50 })).toMatchObject({ status: 409 });
  });
});
