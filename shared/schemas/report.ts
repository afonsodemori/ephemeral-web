import { z } from 'zod';
import { errorKey } from '../utils/error-codes';
import { KEY_CHARS, KEY_PATTERN } from '../utils/keys';

// Shared by the /report form (UForm) and POST /api/reports (server).
// Rules: docs/specs/abuse.md (Abuse handling). Pure module: no Nuxt auto-imports.
// Messages are `errors.*` keys the form translates (app/utils/form-validation.ts).

export const REPORT_REASONS = ['phishing', 'malware', 'spam', 'illegal', 'copyright', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const REPORT_DETAILS_MAX = 2000;
/** The longest email address (RFC 5321's path limit). */
export const REPORT_EMAIL_MAX = 254;

/** Hidden form field: people leave it empty, naive bots fill it in. */
export const REPORT_HONEYPOT_FIELD = 'website';

const KEY_PATH = new RegExp(`^/(?:view/)?(${KEY_CHARS})/?$`);

/**
 * The item key in what a reporter typed: a bare key, a short URL (`<short-host>/<key>`)
 * or a view URL (`<app-host>/view/<key>`), with or without the scheme. The host
 * isn't checked: this module can't read runtime config, and a URL from another
 * environment or a typo in the host still names the key. Null if no key is found.
 */
export function extractItemKey(input: string): string | null {
  const value = input.trim();
  if (KEY_PATTERN.test(value)) return value;

  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`);
  } catch {
    return null;
  }
  if (!['http:', 'https:'].includes(url.protocol)) return null;

  return KEY_PATH.exec(url.pathname)?.[1] ?? null;
}

export const reportSchema = z.object({
  itemKey: z
    .string()
    .refine((value) => extractItemKey(value) !== null, { message: errorKey('report_key_invalid') })
    .transform((value) => extractItemKey(value)!),
  reason: z.enum(REPORT_REASONS, { message: errorKey('report_reason_required') }),
  details: z.string().trim().min(1, errorKey('report_details_required')).max(REPORT_DETAILS_MAX, errorKey('too_long')),
  reporterEmail: z
    .string()
    .trim()
    .max(REPORT_EMAIL_MAX, errorKey('too_long'))
    .pipe(z.union([z.literal(''), z.email(errorKey('email_invalid'))]))
    .optional()
    .transform((value) => value || undefined),
});

export type ReportInput = z.input<typeof reportSchema>;
export type ReportData = z.output<typeof reportSchema>;
