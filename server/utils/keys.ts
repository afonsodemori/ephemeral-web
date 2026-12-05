import { items, type Item, type NewItem } from '../db/schema';
import type { Db } from '../db/client';

const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
// Largest multiple of 62 that fits in a byte. Bytes at or above it are dropped,
// so `byte % 62` hits every character with the same probability.
const BYTE_LIMIT = 256 - (256 % ALPHABET.length);

/** Random base62 key. Never sequential: keys come from `crypto.getRandomValues`. */
export function generateKey(length = 7): string {
  let key = '';
  const bytes = new Uint8Array(length * 2);

  while (key.length < length) {
    crypto.getRandomValues(bytes);
    for (const byte of bytes) {
      if (byte >= BYTE_LIMIT) continue;
      key += ALPHABET[byte % ALPHABET.length];
      if (key.length === length) break;
    }
  }

  return key;
}

const SHORT_ATTEMPTS = 3;
const LONG_ATTEMPTS = 3;

function isKeyConflict(error: unknown): boolean {
  return (
    error instanceof Error &&
    'code' in error &&
    error.code === 'SQLITE_CONSTRAINT_UNIQUE' &&
    error.message.includes('items.key')
  );
}

/**
 * Inserts an item under a fresh random key. Retries on a key conflict:
 * 3 attempts with 7 chars, then 3 with 8 chars, then gives up.
 * `generate` is replaceable so tests can force a conflict.
 */
export function insertWithUniqueKey(
  db: Db,
  values: Omit<NewItem, 'id' | 'key'>,
  generate: (length: number) => string = generateKey,
): Item {
  for (let attempt = 0; attempt < SHORT_ATTEMPTS + LONG_ATTEMPTS; attempt++) {
    const key = generate(attempt < SHORT_ATTEMPTS ? 7 : 8);
    try {
      return db
        .insert(items)
        .values({ ...values, key })
        .returning()
        .get();
    } catch (error) {
      if (!isKeyConflict(error)) throw error;
    }
  }

  throw new Error(`No free key after ${SHORT_ATTEMPTS + LONG_ATTEMPTS} attempts`);
}

/**
 * Inserts an item under a chosen key, once (no retry). Null if the key is taken:
 * any existing row counts, tombstones included, since keys are never reused.
 */
export function insertWithKey(db: Db, values: Omit<NewItem, 'id' | 'key'>, key: string): Item | null {
  try {
    return db
      .insert(items)
      .values({ ...values, key })
      .returning()
      .get();
  } catch (error) {
    if (isKeyConflict(error)) return null;
    throw error;
  }
}
