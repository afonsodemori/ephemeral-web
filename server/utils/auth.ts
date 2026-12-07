import { eq } from 'drizzle-orm';
import { users, type User } from '../db/schema';
import { adminEntry, parseAdminUsers } from './admin';
import { upsertUser, type OAuthProfile } from './users';

/** An event the session can be written with: an h3 handler's or nuxt-auth-utils' callback event. */
type AuthEvent = Parameters<typeof setUserSession>[0];

/** The only admin check. Admins are listed as `provider:id` in `NUXT_ADMIN_USERS`. */
export function isAdmin(user: Pick<User, 'provider' | 'providerUserId'>): boolean {
  return parseAdminUsers(useRuntimeConfig().adminUsers).has(adminEntry(user.provider, user.providerUserId));
}

/**
 * Records the login and starts a session. A banned user gets no session and a 403.
 * The avatar URL goes only into the session, never into the DB.
 * Used by the OAuth callback (and the e2e test login fixture).
 */
export async function signIn(event: AuthEvent, profile: OAuthProfile, avatarUrl: string | null): Promise<User> {
  const user = upsertUser(useDb(), profile);

  if (user.bannedAt) {
    throw createError({ status: 403, message: 'This account is banned.' });
  }

  await setUserSession(event, { user: { publicId: user.publicId, avatarUrl } });

  return user;
}

/**
 * The signed-in user, or null: no session, an outdated one, an unknown user or a banned one.
 * Never throws: for public routes that only show more to the user, such as an item's owner.
 * Anything that creates or deletes uses requireUser().
 */
export async function currentUser(event: AuthEvent): Promise<User | null> {
  const session = await getUserSession(event);
  const publicId = session.user?.publicId;
  if (typeof publicId !== 'string') return null;

  const user = useDb().select().from(users).where(eq(users.publicId, publicId)).get();
  return user && !user.bannedAt ? user : null;
}

/**
 * Requires a signed-in user who isn't banned. Sealed sessions can't be revoked,
 * so the ban is checked in the DB on every call. Use it on every create or delete.
 * Throws 401 without a session (or for an unknown user or an outdated session),
 * 403 for a banned user.
 */
export async function requireUser(event: AuthEvent): Promise<User> {
  const session = await requireUserSession(event);
  const publicId = session.user.publicId;
  // Sessions from before #54 have no publicId.
  if (typeof publicId !== 'string') throw createError({ status: 401, message: 'Unauthorized' });

  const user = useDb().select().from(users).where(eq(users.publicId, publicId)).get();

  if (!user) throw createError({ status: 401, message: 'Unauthorized' });
  if (user.bannedAt) throw createError({ status: 403, message: 'This account is banned.' });

  return user;
}
