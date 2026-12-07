import type { FormError } from '@nuxt/ui';
import { customExpiryError, expiryPolicy, type ExpiryInput } from '#shared/utils/expiry';
import type { ErrorTranslator } from './form-validation';

/**
 * UForm `validate` for the expiry fields: checks a custom time against the user's
 * range, with a fresh `now` on every run. The server checks again (resolveExpiry).
 * The message is its code (`expiry_out_of_range`), translated by `translate`.
 */
export function validateExpiry(state: Partial<ExpiryInput>, isAdmin: boolean, translate: ErrorTranslator): FormError[] {
  if (state.expiry !== 'custom') return [];
  const at = state.expiresAt ? new Date(state.expiresAt) : null;
  const error = customExpiryError(at, expiryPolicy(isAdmin));
  return error ? [{ name: 'expiresAt', message: translate(error) }] : [];
}
