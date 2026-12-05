import type { FormError } from '@nuxt/ui';
import { customExpiryError, expiryPolicy, type ExpiryInput } from '#shared/utils/expiry';

/**
 * UForm `validate` for the expiry fields: checks a custom time against the user's
 * range, with a fresh `now` on every run. The server checks again (resolveExpiry).
 */
export function validateExpiry(state: Partial<ExpiryInput>, isAdmin: boolean): FormError[] {
  if (state.expiry !== 'custom') return [];
  const at = state.expiresAt ? new Date(state.expiresAt) : null;
  const message = customExpiryError(at, expiryPolicy(isAdmin));
  return message ? [{ name: 'expiresAt', message }] : [];
}
