import type { FormError } from '@nuxt/ui';
import { customKeyError } from '#shared/utils/keys';

/**
 * UForm `validate` for the chosen key: checks the role's minimum length before
 * submit. The server checks again, and only it knows whether the key is taken.
 */
export function validateCustomKey(state: { customKey?: string }, isAdmin: boolean): FormError[] {
  if (state.customKey === undefined) return [];
  const message = customKeyError(state.customKey.trim(), isAdmin);
  return message ? [{ name: 'customKey', message }] : [];
}
