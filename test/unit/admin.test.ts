import { describe, expect, it } from 'vitest';
import { parseAdminIds } from '../../server/utils/admin';

describe('parseAdminIds', () => {
  it('parses comma-separated IDs and ignores spaces', () => {
    expect(parseAdminIds(' 123, 456 ,789 ')).toEqual(new Set([123, 456, 789]));
  });

  it.each([undefined, null, '', ' ', ','])('returns no IDs for %j', (raw) => {
    expect(parseAdminIds(raw)).toEqual(new Set());
  });

  it('drops entries that are not plain numeric IDs', () => {
    expect(parseAdminIds('123,afonsodemori,12a,-5,1.5,0x10,,456')).toEqual(new Set([123, 456]));
  });

  it('accepts a single ID that Nuxt parsed into a number', () => {
    expect(parseAdminIds(123)).toEqual(new Set([123]));
  });

  it('collapses duplicates', () => {
    expect(parseAdminIds('1,1, 1')).toEqual(new Set([1]));
  });
});
