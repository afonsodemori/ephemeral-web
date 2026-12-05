import { z } from 'zod';
import { PASSWORD_MAX } from '../utils/password';

// Item password fields. Pure module: no Nuxt auto-imports.

/** Anything not blank, trimmed, at most PASSWORD_MAX characters. Trimmed the same way at unlock. */
export const passwordField = z
  .string()
  .trim()
  .min(1, 'Enter a password.')
  .max(PASSWORD_MAX, `At most ${PASSWORD_MAX} characters.`);

/** POST /api/items/:key/unlock and the view page's unlock form. */
export const unlockSchema = z.object({ password: passwordField });

export type UnlockInput = z.output<typeof unlockSchema>;
