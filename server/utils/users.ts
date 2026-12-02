import { users, type User } from '../db/schema';
import type { Db } from '../db/client';

export interface GitHubProfile {
  githubId: number;
  login: string;
  avatarUrl: string | null;
}

/**
 * Creates the user on first login, or refreshes the profile and `lastLoginAt`.
 * Never touches `bannedAt`. Returns the stored row.
 */
export function upsertUser(db: Db, profile: GitHubProfile, now = new Date()): User {
  return db
    .insert(users)
    .values({ ...profile, createdAt: now, lastLoginAt: now })
    .onConflictDoUpdate({
      target: users.githubId,
      set: { login: profile.login, avatarUrl: profile.avatarUrl, lastLoginAt: now },
    })
    .returning()
    .get();
}
