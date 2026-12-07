import { describe, expect, it } from 'vitest';
import {
  CONTENT_URL_KEY_INFO,
  deriveContentKey,
  signContentUrl,
  verifyContentSignature,
} from '../../server/utils/content-signing';
import { contentUrlWith } from '../../shared/utils/item-urls';

const SECRET = 'test-app-secret-at-least-32-characters-long';
const HOST = 'https://content.example';
const NOW = new Date('2026-12-06T12:00:00Z');
const EXP = NOW.getTime() / 1000 + 3600;

const k = deriveContentKey(SECRET);

/** Splits a signed URL into what the content host reads: the key from the path, `exp` and `sig` from the query. */
function parts(url: string) {
  const parsed = new URL(url);
  return {
    key: parsed.pathname.slice(1),
    exp: parsed.searchParams.get('exp') ?? undefined,
    sig: parsed.searchParams.get('sig') ?? undefined,
  };
}

describe('deriveContentKey', () => {
  it('derives 32 bytes, the same for the same secret', () => {
    expect(k).toHaveLength(32);
    expect(deriveContentKey(SECRET).equals(k)).toBe(true);
  });

  it('derives another key from another secret or another info', () => {
    expect(deriveContentKey(`${SECRET}!`).equals(k)).toBe(false);
    expect(deriveContentKey(SECRET, `${CONTENT_URL_KEY_INFO}x`).equals(k)).toBe(false);
  });
});

describe('signContentUrl and verifyContentSignature', () => {
  const url = signContentUrl(HOST, 'AbC123x', EXP, k);

  it('signs `<content-host>/<key>?exp=…&sig=…`, and the signed URL verifies', () => {
    expect(url).toMatch(new RegExp(`^${HOST}/AbC123x\\?exp=${EXP}&sig=[A-Za-z0-9_-]{43}$`));
    expect(verifyContentSignature(parts(url), k, NOW)).toBe(true);
  });

  it('accepts a trailing slash on the host', () => {
    expect(signContentUrl(`${HOST}/`, 'AbC123x', EXP, k)).toBe(url);
  });

  it('still verifies with `download` or `raw` appended', () => {
    expect(verifyContentSignature(parts(contentUrlWith(url, 'download')), k, NOW)).toBe(true);
    expect(contentUrlWith(url, 'raw')).toBe(`${url}&raw`);
    expect(contentUrlWith(`${HOST}/AbC123x`, 'download')).toBe(`${HOST}/AbC123x?download`);
    // A video's transcoded version and poster (#77) keep the same signature, flags combined.
    expect(contentUrlWith(url, 'transcoded', 'download')).toBe(`${url}&transcoded&download`);
    expect(verifyContentSignature(parts(contentUrlWith(url, 'transcoded', 'download')), k, NOW)).toBe(true);
    expect(contentUrlWith(`${HOST}/AbC123x`, 'poster')).toBe(`${HOST}/AbC123x?poster`);
    expect(contentUrlWith(`${HOST}/AbC123x`)).toBe(`${HOST}/AbC123x`);
  });

  it('fails for another key', () => {
    expect(verifyContentSignature({ ...parts(url), key: 'AbC123y' }, k, NOW)).toBe(false);
  });

  it('fails with another signing key', () => {
    expect(verifyContentSignature(parts(url), deriveContentKey(`${SECRET}!`), NOW)).toBe(false);
  });

  it('fails for a changed `exp`', () => {
    expect(verifyContentSignature({ ...parts(url), exp: String(EXP + 1) }, k, NOW)).toBe(false);
    expect(verifyContentSignature({ ...parts(url), exp: `0${EXP}` }, k, NOW)).toBe(false);
  });

  it('fails for a changed or truncated signature', () => {
    const { sig } = parts(url);
    const changed = `${sig!.slice(0, -1)}${sig!.endsWith('A') ? 'B' : 'A'}`;
    expect(verifyContentSignature({ ...parts(url), sig: changed }, k, NOW)).toBe(false);
    expect(verifyContentSignature({ ...parts(url), sig: sig!.slice(0, -1) }, k, NOW)).toBe(false);
    expect(verifyContentSignature({ ...parts(url), sig: `${sig}A` }, k, NOW)).toBe(false);
    expect(verifyContentSignature({ ...parts(url), sig: '' }, k, NOW)).toBe(false);
  });

  it('fails once `exp` is reached', () => {
    const past = signContentUrl(HOST, 'AbC123x', NOW.getTime() / 1000 - 1, k);
    expect(verifyContentSignature(parts(past), k, NOW)).toBe(false);
    expect(verifyContentSignature(parts(url), k, new Date(EXP * 1000))).toBe(false);
  });

  it('fails for a non-numeric, missing or repeated `exp` or `sig`', () => {
    const { sig } = parts(url);
    for (const exp of ['abc', '1e12', '-1', ' 1', '', undefined, [String(EXP), String(EXP)]]) {
      expect(verifyContentSignature({ key: 'AbC123x', exp, sig }, k, NOW), String(exp)).toBe(false);
    }
    expect(verifyContentSignature({ key: 'AbC123x', exp: String(EXP), sig: undefined }, k, NOW)).toBe(false);
    expect(verifyContentSignature({ key: 'AbC123x', exp: String(EXP), sig: [sig, sig] }, k, NOW)).toBe(false);
  });
});
