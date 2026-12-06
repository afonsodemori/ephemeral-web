import { createHmac, hkdfSync, timingSafeEqual } from 'node:crypto';
import { contentUrlFor } from '../../shared/utils/item-urls';

// Signed content URLs for password-protected files (#76). Rules: docs/specs/files.md
// (Password-protected files). Pure module: no Nitro imports.

/** HKDF `info`: a label of its own, so the key is distinct from every other secret derived from the app secret. */
export const CONTENT_URL_KEY_INFO = 'ephemeral:content-url:v1';

/** Long enough to play a long video to the end with Range requests. Never past the item's expiry. */
export const CONTENT_URL_TTL_SECONDS = 4 * 60 * 60;

/** Unix seconds, digits only: `exp` is signed as the string received, so no other spelling is accepted. */
const EXP_PATTERN = /^[0-9]{1,12}$/;
/** base64url of a 32-byte HMAC-SHA256, without padding. */
const SIG_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** The signing key: HKDF-SHA256 of the app secret, 32 bytes. */
export function deriveContentKey(secret: string, info = CONTENT_URL_KEY_INFO): Buffer {
  return Buffer.from(hkdfSync('sha256', secret, '', info, 32));
}

function sign(key: string, exp: string, k: Buffer): string {
  return createHmac('sha256', k).update(`${key}.${exp}`).digest('base64url');
}

/**
 * `<content-host>/<key>?exp=<unix seconds>&sig=<base64url HMAC>`. The signature covers the key and
 * `exp` only, so `&download` or `&raw` can be appended.
 */
export function signContentUrl(contentUrl: string, key: string, exp: number, k: Buffer): string {
  const expires = String(exp);
  return `${contentUrlFor({ contentUrl }, key)}?exp=${expires}&sig=${sign(key, expires, k)}`;
}

/**
 * Whether `sig` signs `key` and `exp`, and `exp` is still ahead of `now`. `exp` and `sig` come straight
 * from the query: anything but one well-formed value each fails. Compared in constant time.
 */
export function verifyContentSignature(
  { key, exp, sig }: { key: string; exp: unknown; sig: unknown },
  k: Buffer,
  now = new Date(),
): boolean {
  if (typeof exp !== 'string' || typeof sig !== 'string') return false;
  if (!EXP_PATTERN.test(exp) || !SIG_PATTERN.test(sig)) return false;
  if (Number(exp) * 1000 <= now.getTime()) return false;

  const expected = Buffer.from(sign(key, exp, k));
  const actual = Buffer.from(sig);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
