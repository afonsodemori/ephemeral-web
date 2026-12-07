import { z } from 'zod';
import { customKeyField } from './custom-key';
import { expiryFields, requireCustomExpiry } from './expiry';
import { passwordField } from './password';

// Shared by the dashboard form (UForm) and POST /api/pastes (readValidatedBody).
// Rules: docs/specs/mvp.md (Limits). Pure module: no Nuxt auto-imports.

/** 100 KB, counted in UTF-8 bytes, not characters. */
export const PASTE_MAX_BYTES = 100 * 1024;

const encoder = new TextEncoder();

/** UTF-8 byte length, the same in the browser and on the server. */
export function byteLength(value: string): number {
  return encoder.encode(value).length;
}

/** Content is stored exactly as typed (no trim), but must not be blank. */
export const pasteSchema = z
  .object({
    content: z
      .string()
      .refine((value) => value.trim().length > 0, { message: 'Enter some text.', abort: true })
      .refine((value) => byteLength(value) <= PASTE_MAX_BYTES, { message: 'At most 100 KB.' }),
    /** Rendered as Markdown on the user-content host (#102). Omitted = plain text. */
    markdown: z.boolean().optional(),
    customKey: customKeyField.optional(),
    password: passwordField.optional(),
    ...expiryFields,
  })
  .superRefine(requireCustomExpiry);

export type PasteInput = z.output<typeof pasteSchema>;
