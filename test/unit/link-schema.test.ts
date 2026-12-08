import { describe, expect, it } from 'vitest';
import { createLinkSchema, LINK_URL_MAX } from '../../shared/schemas/link';

const schema = createLinkSchema({
  appUrl: 'https://ephemeral.example.dev',
  shortUrl: 'https://fns.example',
  contentUrl: 'http://usercontent.example:3000',
});

const urlOfLength = (length: number) => {
  const prefix = 'https://example.com/';
  return prefix + 'a'.repeat(length - prefix.length);
};

describe('link schema', () => {
  it.each([
    'https://example.com',
    'http://example.com/path?q=1#frag',
    'https://sub.fns.example/x',
    urlOfLength(LINK_URL_MAX),
  ])('accepts %s', (url) => {
    expect(schema.safeParse({ url }).success).toBe(true);
  });

  it('trims surrounding whitespace', () => {
    expect(schema.parse({ url: '  https://example.com  ' })).toMatchObject({ url: 'https://example.com' });
  });

  it('expires in 1 week unless told otherwise', () => {
    expect(schema.parse({ url: 'https://example.com' })).toEqual({ url: 'https://example.com', expiry: '1w' });
  });

  it('accepts a custom expiry with a time', () => {
    const input = { url: 'https://example.com', expiry: 'custom', expiresAt: '2026-12-06T12:00:00.000Z' };
    expect(schema.parse(input)).toEqual(input);
  });

  it.each([
    ['an unknown choice', { expiry: '3d' }],
    ['custom without a time', { expiry: 'custom' }],
    ['custom with a malformed time', { expiry: 'custom', expiresAt: 'tomorrow' }],
  ])('rejects %s', (_, fields) => {
    expect(schema.safeParse({ url: 'https://example.com', ...fields }).success).toBe(false);
  });

  it.each([
    ['empty', ''],
    ['not a URL', 'example.com'],
    ['javascript:', 'javascript:alert(1)'],
    ['data:', 'data:text/html,<script>alert(1)</script>'],
    ['ftp:', 'ftp://example.com/file'],
    ['user and password', 'https://user:pass@example.com'],
    ['user only', 'https://user@example.com'],
    ['the app host', 'https://ephemeral.example.dev/dashboard'],
    ['the short host', 'https://fns.example/abc1234'],
    ['the short host over http', 'http://fns.example/abc1234'],
    ['the short host, uppercase', 'https://FNS.EXAMPLE/abc1234'],
    ['the short host, trailing dot', 'https://fns.example./abc1234'],
    ['the short host on another port', 'https://fns.example:8443/abc1234'],
    ['the content host', 'http://usercontent.example:3000/x'],
    ['the content host without its port', 'https://usercontent.example/x'],
    ['too long', urlOfLength(LINK_URL_MAX + 1)],
  ])('rejects %s', (_, url) => {
    expect(schema.safeParse({ url }).success).toBe(false);
  });

  // #106: messages are keys the form translates (app/utils/form-validation.ts), never English.
  it.each([
    ['', 'errors.url_required'],
    ['example.com', 'errors.url_invalid'],
    ['javascript:alert(1)', 'errors.url_scheme'],
    ['https://user:pass@example.com', 'errors.url_credentials'],
    ['https://fns.example/abc1234', 'errors.url_own_host'],
    [urlOfLength(LINK_URL_MAX + 1), 'errors.too_long'],
  ])('says why %j is refused with a message key', (url, key) => {
    expect(schema.safeParse({ url }).error?.issues[0]).toMatchObject({ path: ['url'], message: key });
  });

  it('carries the URL limit in the issue, for the message', () => {
    expect(schema.safeParse({ url: urlOfLength(LINK_URL_MAX + 1) }).error?.issues[0]).toMatchObject({
      code: 'too_big',
      maximum: LINK_URL_MAX,
    });
  });

  it('asks for the custom time with a message key', () => {
    expect(schema.safeParse({ url: 'https://example.com', expiry: 'custom' }).error?.issues[0]).toMatchObject({
      path: ['expiresAt'],
      message: 'errors.expiry_date_required',
    });
  });

  describe('password', () => {
    it('is optional', () => {
      expect(schema.parse({ url: 'https://example.com' })).not.toHaveProperty('password');
    });

    it('is trimmed', () => {
      expect(schema.parse({ url: 'https://example.com', password: ' secret ' })).toMatchObject({ password: 'secret' });
    });

    it.each(['', '   ', 'a'.repeat(129)])('rejects %j', (password) => {
      expect(schema.safeParse({ url: 'https://example.com', password }).success).toBe(false);
    });

    it.each([
      ['  ', 'errors.password_required'],
      ['a'.repeat(129), 'errors.too_long'],
    ])('says why %j is refused with a message key', (password, key) => {
      expect(schema.safeParse({ url: 'https://example.com', password }).error?.issues[0]?.message).toBe(key);
    });
  });

  describe('customKey', () => {
    it('is optional', () => {
      expect(schema.parse({ url: 'https://example.com' })).not.toHaveProperty('customKey');
    });

    it('is trimmed', () => {
      expect(schema.parse({ url: 'https://example.com', customKey: ' my-talk ' })).toMatchObject({
        customKey: 'my-talk',
      });
    });

    it.each(['', 'a.b', 'a b', 'a'.repeat(33)])('rejects %j', (customKey) => {
      expect(schema.safeParse({ url: 'https://example.com', customKey }).success).toBe(false);
    });

    // #112: switched on and left empty is its own message, and the only one.
    it.each(['', '   '])('asks for a key when it is %j, and says only that', (customKey) => {
      expect(schema.safeParse({ url: 'https://example.com', customKey }).error?.issues).toEqual([
        expect.objectContaining({ path: ['customKey'], message: 'errors.custom_key_required' }),
      ]);
    });

    it('says why with a message key and the maximum length as a param', () => {
      expect(schema.safeParse({ url: 'https://example.com', customKey: 'a.b' }).error?.issues[0]).toMatchObject({
        path: ['customKey'],
        message: 'errors.custom_key_chars',
        params: { max: 32 },
      });
    });
  });
});
