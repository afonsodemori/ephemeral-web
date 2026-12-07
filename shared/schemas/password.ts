import { z } from 'zod';
import { errorKey } from '../utils/error-codes';
import { PASSWORD_MAX } from '../utils/password';

// Item password fields. Messages are `errors.*` keys. Pure module: no Nuxt auto-imports.

/** Anything not blank, trimmed, at most PASSWORD_MAX characters. Trimmed the same way at unlock. */
export const passwordField = z
  .string()
  .trim()
  .min(1, errorKey('password_required'))
  .max(PASSWORD_MAX, errorKey('too_long'));

/** POST /api/items/:key/unlock and the view page's unlock form. */
export const unlockSchema = z.object({ password: passwordField });

export type UnlockInput = z.output<typeof unlockSchema>;
