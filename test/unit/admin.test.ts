import { describe, expect, it } from 'vitest';
import { parseAdminUsers } from '../../server/utils/admin';

describe('parseAdminUsers', () => {
  it('parses comma-separated provider:id entries and ignores spaces', () => {
    expect(parseAdminUsers(' google:123, google:456 ,google:789 ')).toEqual(
      new Set(['google:123', 'google:456', 'google:789']),
    );
  });

  it.each([undefined, null, '', ' ', ','])('returns no entries for %j', (raw) => {
    expect(parseAdminUsers(raw)).toEqual(new Set());
  });

  it('keeps long numeric IDs as exact strings', () => {
    expect(parseAdminUsers('google:110248495921238986420')).toEqual(new Set(['google:110248495921238986420']));
  });

  it('drops entries without a provider or an ID', () => {
    expect(parseAdminUsers('123,google:,:123,goo gle:1,google:1 2,google:5')).toEqual(new Set(['google:5']));
  });

  it('lowercases the provider but not the ID', () => {
    expect(parseAdminUsers('Google:AbC')).toEqual(new Set(['google:AbC']));
  });

  it('collapses duplicates', () => {
    expect(parseAdminUsers('google:1,google:1, google:1')).toEqual(new Set(['google:1']));
  });
});
