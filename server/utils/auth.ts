import { eq } from 'drizzle-orm';
import { users, type User } from '../db/schema';
import { parseAdminIds } from './admin';
import { upsertUser, type GitHubProfile } from './users';

/** An event the session can be written with: an h3 handler's or nuxt-auth-utils' callback event. */
type AuthEvent = Parameters<typeof setUserSession>[0];

/** The only admin check. Admins are listed by numeric ID in `NUXT_ADMIN_GITHUB_IDS`. */
export function isAdmin(githubId: number): boolean {
  return parseAdminIds(useRuntimeConfig().adminGithubIds).has(githubId);
}

/**
 * Records the login and starts a session. A banned user gets no session and a 403.
 * Used by the GitHub OAuth callback (and the e2e test login fixture).
 */
export async function signIn(event: AuthEvent, profile: GitHubProfile): Promise<User> {
  const user = upsertUser(useDb(), profile);

  if (user.bannedAt) {
    throw createError({ status: 403, message: 'This account is banned.' });
  }

  await setUserSession(event, {
    user: { githubId: user.githubId, login: user.login, avatarUrl: user.avatarUrl },
  });

  return user;
}

/**
 * Requires a signed-in user who isn't banned. Sealed sessions can't be revoked,
 * so the ban is checked in the DB on every call. Use it on every create or delete.
 * Throws 401 without a session (or for an unknown user), 403 for a banned user.
 */
export async function requireUser(event: AuthEvent): Promise<User> {
  const session = await requireUserSession(event);
  const user = useDb().select().from(users).where(eq(users.githubId, session.user.githubId)).get();

  if (!user) throw createError({ status: 401, message: 'Unauthorized' });
  if (user.bannedAt) throw createError({ status: 403, message: 'This account is banned.' });

  return user;
}
