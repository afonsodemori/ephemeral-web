import type { FormError } from '@nuxt/ui';
import { customKeyError } from '#shared/utils/keys';
import type { ErrorTranslator } from './form-validation';

/**
 * UForm `validate` for the chosen key: checks the role's minimum length before
 * submit. The server checks again, and only it knows whether the key is taken.
 * The message is its code (`custom_key_*`), translated by `translate`.
 */
export function validateCustomKey(
  state: { customKey?: string },
  isAdmin: boolean,
  translate: ErrorTranslator,
): FormError[] {
  if (state.customKey === undefined) return [];
  const error = customKeyError(state.customKey.trim(), isAdmin);
  return error ? [{ name: 'customKey', message: translate(error) }] : [];
}
