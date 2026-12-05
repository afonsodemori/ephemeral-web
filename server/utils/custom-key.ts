import { CUSTOM_KEY_TAKEN_MESSAGE, customKeyError } from '../../shared/utils/keys';
import type { Db } from '../db/client';
import type { Item, NewItem, User } from '../db/schema';

// Chosen keys on create (#61). Key rules live in shared/utils/keys.ts. Both helpers
// are synchronous, so the quota check and the insert still run in one tick.

/** Checks a chosen key against the user's role: 400 with a message for the form if it isn't allowed. */
export function assertCustomKeyAllowed(key: string, user: Pick<User, 'provider' | 'providerUserId'>): void {
  const message = customKeyError(key, isAdmin(user));
  if (message) throw createError({ status: 400, message });
}

/** Inserts under the chosen key (409 if taken), or under a fresh random key. */
export function insertItem(db: Db, values: Omit<NewItem, 'id' | 'key'>, customKey?: string): Item {
  if (customKey === undefined) return insertWithUniqueKey(db, values);

  const item = insertWithKey(db, values, customKey);
  if (!item) throw createError({ status: 409, message: CUSTOM_KEY_TAKEN_MESSAGE });
  return item;
}
