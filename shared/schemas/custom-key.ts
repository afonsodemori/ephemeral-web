import { z } from 'zod';
import { CUSTOM_KEY_CHARS_MESSAGE, KEY_PATTERN } from '../utils/keys';

// The chosen-key field of every create form. Checks the shape only: the role's
// minimum length is checked on the server by customKeyError().
// Pure module: no Nuxt auto-imports.

export const customKeyField = z.string().trim().regex(KEY_PATTERN, CUSTOM_KEY_CHARS_MESSAGE);
