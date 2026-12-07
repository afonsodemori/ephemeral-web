import { z } from 'zod';
import { errorKey } from '../utils/error-codes';
import { DEFAULT_EXPIRY, EXPIRY_CHOICES } from '../utils/expiry';

// The expiry fields of every create form. Checks the shape only: whether the user's
// role allows the choice is checked on the server by resolveExpiry().
// Pure module: no Nuxt auto-imports.

export const expiryFields = {
  expiry: z.enum(EXPIRY_CHOICES).default(DEFAULT_EXPIRY),
  /** ISO-8601 time. Required for `custom`, ignored otherwise. */
  expiresAt: z.iso.datetime({ offset: true }).optional(),
};

/** Requires `expiresAt` when `expiry` is `custom`. Use with `.superRefine()`. */
export function requireCustomExpiry(value: { expiry: string; expiresAt?: string }, ctx: z.RefinementCtx): void {
  if (value.expiry === 'custom' && !value.expiresAt) {
    ctx.addIssue({ code: 'custom', path: ['expiresAt'], message: errorKey('expiry_date_required') });
  }
}
