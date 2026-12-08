// What the app accepts as an item key: legacy custom keys (imported from another
// project) and user-chosen keys (#61). Broader than what `generateKey` produces
// (random base62, 7–8 chars). Pure module: no Nuxt auto-imports.

import type { ErrorDetail } from './error-codes';

/** Accepted key characters and length, for building path regexes. */
export const KEY_CHARS = '[0-9A-Za-z_-]{1,32}';

export const KEY_PATTERN = new RegExp(`^${KEY_CHARS}$`);

export function isValidKey(key: string): boolean {
  return KEY_PATTERN.test(key);
}

/** Minimum length of a chosen key for users and for admins. Both share the accepted-key cap. */
export const CUSTOM_KEY_MIN_USER = 6;
export const CUSTOM_KEY_MIN_ADMIN = 1;
export const CUSTOM_KEY_MAX = 32;

/** A chosen key with other characters, or longer than `CUSTOM_KEY_MAX`. The schema's check too. */
export const CUSTOM_KEY_CHARS_ERROR = {
  code: 'custom_key_chars',
  params: { max: CUSTOM_KEY_MAX },
} as const satisfies ErrorDetail;

/** A chosen key left empty (the field switched on). The schema's check too. */
export const CUSTOM_KEY_REQUIRED_ERROR = { code: 'custom_key_required' } as const satisfies ErrorDetail;

export function customKeyMinLength(isAdmin: boolean): number {
  return isAdmin ? CUSTOM_KEY_MIN_ADMIN : CUSTOM_KEY_MIN_USER;
}

/**
 * Why a chosen key isn't allowed for this role, or null if it is. Case-sensitive,
 * like generated keys. Whether it's taken (`custom_key_taken`) is only known at insert time.
 * An empty key has its own code, so `custom_key_too_short` never reads "at least 1" (#112).
 */
export function customKeyError(key: string, isAdmin: boolean): ErrorDetail | null {
  if (key === '') return CUSTOM_KEY_REQUIRED_ERROR;
  if (!isValidKey(key)) return CUSTOM_KEY_CHARS_ERROR;
  const min = customKeyMinLength(isAdmin);
  if (key.length < min) return { code: 'custom_key_too_short', params: { min } };
  return null;
}
