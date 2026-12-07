import { describe, expect, it } from 'vitest';
import { extractItemKey, REPORT_DETAILS_MAX, reportSchema } from '../../shared/schemas/report';

describe('extractItemKey', () => {
  it.each([
    ['a bare 7-char key', 'abc1234', 'abc1234'],
    ['a bare 8-char key', 'AbC12345', 'AbC12345'],
    ['a key with surrounding spaces', '  abc1234\n', 'abc1234'],
    ['a short URL', 'https://fns.fyi/abc1234', 'abc1234'],
    ['a short URL over http', 'http://staging.fns.fyi/abc1234', 'abc1234'],
    ['a short URL without scheme', 'fns.fyi/abc1234', 'abc1234'],
    ['a short URL with a trailing slash', 'https://fns.fyi/abc1234/', 'abc1234'],
    ['a short URL with a query', 'https://fns.fyi/abc1234?utm=x', 'abc1234'],
    ['a dev short URL with a port', 'http://fns.localhost:3000/abc1234', 'abc1234'],
    ['a view URL', 'https://ephemeral.afonso.dev/view/Xyz98765', 'Xyz98765'],
    ['a view URL without scheme', 'ephemeral.afonso.dev/view/abc1234', 'abc1234'],
    ['a bare custom key', 'my-link', 'my-link'],
    ['a bare 1-char key', 'x', 'x'],
    ['a bare 32-char key', 'a'.repeat(32), 'a'.repeat(32)],
    ['a short URL with a custom key', 'https://fns.fyi/docs_2024', 'docs_2024'],
    ['a short URL with a custom key, without scheme', 'fns.fyi/my-link', 'my-link'],
    ['a view URL with a custom key', 'https://ephemeral.afonso.dev/view/my-link', 'my-link'],
  ])('extracts the key from %s', (_, input, key) => {
    expect(extractItemKey(input)).toBe(key);
  });

  it.each([
    ['empty', ''],
    ['too long', 'a'.repeat(33)],
    ['an invalid character', 'abc.123'],
    ['a short URL with an invalid character', 'https://fns.fyi/abc.123'],
    ['a URL without a key', 'https://fns.fyi/'],
    ['another path', 'https://ephemeral.afonso.dev/dashboard/abc1234'],
    ['a nested short path', 'https://fns.fyi/x/abc1234'],
    ['another scheme', 'ftp://fns.fyi/abc1234'],
    ['free text', 'the link someone sent me'],
  ])('finds no key in %s', (_, input) => {
    expect(extractItemKey(input)).toBeNull();
  });
});

describe('report schema', () => {
  const valid = { itemKey: 'https://fns.fyi/abc1234', reason: 'phishing', details: 'Fake bank login.' };
  const parse = (input: Record<string, unknown>) => reportSchema.safeParse({ ...valid, ...input });

  it('accepts a report and keeps only the key', () => {
    expect(reportSchema.parse(valid)).toEqual({ itemKey: 'abc1234', reason: 'phishing', details: 'Fake bank login.' });
  });

  it.each(['phishing', 'malware', 'spam', 'illegal', 'copyright', 'other'])('accepts the reason %s', (reason) => {
    expect(parse({ reason }).success).toBe(true);
  });

  it('trims the details and allows exactly the maximum', () => {
    expect(parse({ details: '  x  ' }).data?.details).toBe('x');
    expect(parse({ details: 'a'.repeat(REPORT_DETAILS_MAX) }).success).toBe(true);
  });

  it('treats an empty email as none and trims a given one', () => {
    expect(parse({ reporterEmail: '' }).data?.reporterEmail).toBeUndefined();
    expect(parse({ reporterEmail: ' me@example.com ' }).data?.reporterEmail).toBe('me@example.com');
  });

  it.each([
    ['an unknown reason', { reason: 'rude' }],
    ['no reason', { reason: undefined }],
    ['blank details', { details: '  \n ' }],
    ['details over the maximum', { details: 'a'.repeat(REPORT_DETAILS_MAX + 1) }],
    ['no key', { itemKey: 'not a link' }],
    ['an invalid email', { reporterEmail: 'nope' }],
    ['a non-string key', { itemKey: 1234567 }],
  ])('rejects %s', (_, input) => {
    expect(parse(input).success).toBe(false);
  });

  // #106: messages are keys the form translates.
  it.each([
    ['itemKey', { itemKey: 'not a link' }, 'errors.report_key_invalid'],
    ['reason', { reason: undefined }, 'errors.report_reason_required'],
    ['reason', { reason: 'rude' }, 'errors.report_reason_required'],
    ['details', { details: '  \n ' }, 'errors.report_details_required'],
    ['details', { details: 'a'.repeat(REPORT_DETAILS_MAX + 1) }, 'errors.too_long'],
    ['reporterEmail', { reporterEmail: 'nope' }, 'errors.email_invalid'],
    ['reporterEmail', { reporterEmail: `${'a'.repeat(250)}@x.io` }, 'errors.too_long'],
  ])('says why %s is refused with a message key', (field, input, key) => {
    expect(parse(input).error?.issues[0]).toMatchObject({ path: [field], message: key });
  });
});
