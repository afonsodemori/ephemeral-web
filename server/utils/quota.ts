import type { User } from '../db/schema';

// Create quota: docs/specs/mvp.md (Limits). Shared by every kind (links, pastes).

export const CREATE_QUOTA = 100;
export const QUOTA_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * Throws 429 once the user has created `CREATE_QUOTA` items in the rolling 24 h
 * window. Admins are exempt. Call it synchronously right before the insert (no
 * `await` in between), so concurrent requests can't both slip under the limit.
 */
export function enforceCreateQuota(user: Pick<User, 'githubId'>, now = new Date()): void {
  if (isAdmin(user.githubId)) return;

  const since = new Date(now.getTime() - QUOTA_WINDOW_MS);
  if (countCreatedSince(useDb(), user.githubId, since) >= CREATE_QUOTA) {
    throw createError({
      status: 429,
      message: `Quota reached: at most ${CREATE_QUOTA} items per 24 hours.`,
    });
  }
}
