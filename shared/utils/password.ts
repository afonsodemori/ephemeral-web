// Item passwords. Pure module: no Nuxt auto-imports. Rules: docs/specs/items.md (Limits).

/** Longest accepted password, in characters. Bounds the hashing work. */
export const PASSWORD_MAX = 128;

const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
// Largest multiple of 26 that fits in a byte. Bytes at or above it are dropped,
// so `byte % 26` hits every letter with the same probability.
const BYTE_LIMIT = 256 - (256 % LETTERS.length);
const GROUPS = 3;
const GROUP_LENGTH = 6;

/** Random `xxxxxx-xxxxxx-xxxxxx` (a–z only, about 84 bits), from `crypto.getRandomValues`. */
export function generatePassword(): string {
  const length = GROUPS * GROUP_LENGTH;
  const bytes = new Uint8Array(length * 2);
  let letters = '';

  while (letters.length < length) {
    crypto.getRandomValues(bytes);
    for (const byte of bytes) {
      if (byte >= BYTE_LIMIT) continue;
      letters += LETTERS[byte % LETTERS.length];
      if (letters.length === length) break;
    }
  }

  return letters.match(new RegExp(`.{${GROUP_LENGTH}}`, 'g'))!.join('-');
}
