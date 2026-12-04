import { users, type AuthProvider, type User } from '../db/schema';
import type { Db } from '../db/client';
import { generateKey } from './keys';

/** Length of `users.public_id`: random base62, about 59 bits. */
export const PUBLIC_ID_LENGTH = 10;

/** Who signed in: the provider and its stable account ID. Nothing else is stored. */
export interface OAuthProfile {
  provider: AuthProvider;
  providerUserId: string;
}

/**
 * Creates the user on first login (with a fresh `publicId`), or refreshes `lastLoginAt`.
 * Never touches `publicId` or `bannedAt`. Returns the stored row.
 */
export function upsertUser(db: Db, profile: OAuthProfile, now = new Date()): User {
  return db
    .insert(users)
    .values({ ...profile, publicId: generateKey(PUBLIC_ID_LENGTH), createdAt: now, lastLoginAt: now })
    .onConflictDoUpdate({
      target: [users.provider, users.providerUserId],
      set: { lastLoginAt: now },
    })
    .returning()
    .get();
}
