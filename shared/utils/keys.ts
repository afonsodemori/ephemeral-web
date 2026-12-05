// What the app accepts as an item key: legacy custom keys (imported from another
// project) and user-chosen keys (#61). Broader than what `generateKey` produces
// (random base62, 7–8 chars). Pure module: no Nuxt auto-imports.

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

export const CUSTOM_KEY_CHARS_MESSAGE = `Use only letters, digits, - and _ (at most ${CUSTOM_KEY_MAX}).`;
export const CUSTOM_KEY_TAKEN_MESSAGE = 'This short URL is already taken. Try another one.';

export function customKeyMinLength(isAdmin: boolean): number {
  return isAdmin ? CUSTOM_KEY_MIN_ADMIN : CUSTOM_KEY_MIN_USER;
}

/**
 * Why a chosen key isn't allowed for this role, or null if it is. Case-sensitive,
 * like generated keys. Whether it's taken is only known at insert time.
 */
export function customKeyError(key: string, isAdmin: boolean): string | null {
  if (!isValidKey(key)) return CUSTOM_KEY_CHARS_MESSAGE;
  const min = customKeyMinLength(isAdmin);
  if (key.length < min) return `At least ${min} characters.`;
  return null;
}
