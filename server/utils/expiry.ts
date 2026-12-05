import { ExpiryNotAllowedError, resolveExpiry, type ExpiryInput } from '../../shared/utils/expiry';
import type { User } from '../db/schema';

/**
 * The `expires_at` for a create request, checked against the user's role. A choice
 * the role may not make answers 400 with a message for the form.
 * Expiry rules live in shared/utils/expiry.ts. Synchronous, so the quota check and
 * the insert still run in one tick.
 */
export function expiresAtFor(
  input: ExpiryInput,
  user: Pick<User, 'provider' | 'providerUserId'>,
  now = new Date(),
): Date | null {
  try {
    return resolveExpiry(input, isAdmin(user), now);
  } catch (error) {
    if (error instanceof ExpiryNotAllowedError) throw createError({ status: 400, message: error.message });
    throw error;
  }
}
