import { z } from 'zod';
import { errorKey } from '../utils/error-codes';
import { CUSTOM_KEY_CHARS_ERROR, CUSTOM_KEY_REQUIRED_ERROR, KEY_PATTERN } from '../utils/keys';

// The chosen-key field of every create form. Checks the shape only: the role's
// minimum length is checked on the server by customKeyError().
// Messages are `errors.*` keys the forms translate (app/utils/form-validation.ts).
// Pure module: no Nuxt auto-imports.

/** A refinement, not `.regex()`: only a refinement's issue carries `params` (the maximum length). */
export const customKeyField = z
  .string()
  .trim()
  // Switched on and left empty: say so, and stop there (not "use only letters…" as well).
  .refine((value) => value !== '', { message: errorKey(CUSTOM_KEY_REQUIRED_ERROR.code), abort: true })
  .refine((value) => KEY_PATTERN.test(value), {
    message: errorKey(CUSTOM_KEY_CHARS_ERROR.code),
    params: CUSTOM_KEY_CHARS_ERROR.params,
  });
