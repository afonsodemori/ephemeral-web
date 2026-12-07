import { z } from 'zod';
import { errorKey } from '../utils/error-codes';
import { MAX_FILE_BYTES } from '../utils/files';
import { customKeyField } from './custom-key';
import { expiryFields, requireCustomExpiry } from './expiry';
import { passwordField } from './password';

// POST /api/files: the metadata, sent before the bytes. Rules: docs/specs/files.md
// (Upload protocol). Pure module: no Nuxt auto-imports. Unknown fields are dropped.
// Messages are `errors.*` keys: the File tab checks the file itself, with the same keys.

export const FILE_NAME_MAX = 255;

export const fileSchema = z
  .object({
    /** The original name. Sanitized on the server (sanitizeFileName()) before it's stored. */
    name: z.string().trim().min(1, errorKey('file_required')).max(FILE_NAME_MAX, errorKey('too_long')),
    /** Declared size in bytes. The upload must match it exactly. */
    size: z
      .number()
      .int()
      .min(1, errorKey('file_empty'))
      .refine((value) => value <= MAX_FILE_BYTES, {
        message: errorKey('file_over_limit'),
        params: { maxBytes: MAX_FILE_BYTES },
      }),
    customKey: customKeyField.optional(),
    /** Opens the file through a signed content URL (#76). Only its hash is stored. */
    password: passwordField.optional(),
    /** The Privacy check (#96): true keeps an image's, video's or audio file's metadata. Omitted: stripped. */
    keepMetadata: z.boolean().optional(),
    ...expiryFields,
  })
  .superRefine(requireCustomExpiry);

export type FileInput = z.output<typeof fileSchema>;
