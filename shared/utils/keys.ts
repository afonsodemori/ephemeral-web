// What the app accepts as an item key: legacy custom keys (imported from another
// project) and, later, user-chosen keys. Broader than what `generateKey` produces
// (random base62, 7–8 chars). Pure module: no Nuxt auto-imports.

/** Accepted key characters and length, for building path regexes. */
export const KEY_CHARS = '[0-9A-Za-z_-]{1,32}';

export const KEY_PATTERN = new RegExp(`^${KEY_CHARS}$`);

export function isValidKey(key: string): boolean {
  return KEY_PATTERN.test(key);
}
