// Error codes the page translates (#106, docs/specs/i18n.md, Error codes). The API stays
// language-neutral: a user-facing error keeps its English `message` and adds `data: { code, params? }`.
// Each code's English text lives only in i18n/locales/en-US.json, under `errors.<code>`; every
// language has its own. Validation messages in shared/schemas/ are the same keys (`errors.<code>`).
// Pure module: no Nuxt auto-imports.

import { formatDurationMs } from './durations';
import { formatBytes } from './files';

/** Every code, one per message. A unit test checks each has `errors.<code>` in every message file. */
export const ERROR_CODES = [
  // Create: quota, expiry, chosen key, role.
  'quota_reached',
  'expiry_never_not_allowed',
  'expiry_too_long',
  'expiry_out_of_range',
  'custom_key_chars',
  'custom_key_too_short',
  'custom_key_required',
  'custom_key_taken',
  'account_banned',
  'uploads_admin_only',
  // Files: type, size, disk.
  'file_unsupported',
  'file_executable_zip',
  'file_unreadable_image',
  'file_unreadable_video',
  'file_unreadable_audio',
  'file_too_large',
  'storage_full',
  // Upload chunks and request bodies.
  'upload_expired',
  'upload_in_progress',
  'upload_offset_required',
  'chunk_too_large',
  'chunk_offset_mismatch',
  'chunk_past_declared_size',
  'chunk_over_length',
  'chunk_length_mismatch',
  'content_length_required',
  'content_length_invalid',
  'body_too_large',
  // Unlock and reports.
  'too_many_attempts',
  'wrong_password',
  'too_many_reports',
  'report_invalid',
  // Form validation (shared/schemas/): never a response's `data.code`. A body that fails its schema
  // gets h3's own 400, whose `message` lists the zod issues with these keys.
  'too_long',
  'url_required',
  'url_invalid',
  'url_scheme',
  'url_credentials',
  'url_own_host',
  'password_required',
  'paste_required',
  'paste_too_large',
  'expiry_date_required',
  'report_key_invalid',
  'report_reason_required',
  'report_details_required',
  'email_invalid',
  'file_required',
  'file_empty',
  'file_over_limit',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

/**
 * Plain values, never pre-formatted English. Named by what they hold, and formatted by name
 * (formatErrorParams()): `…Ms` a duration in milliseconds, `…Bytes` a size, a list of strings,
 * any other number a number.
 */
export type ErrorParamValue = number | string | readonly string[];
export type ErrorParams = Record<string, ErrorParamValue>;

/** What an API error carries in `data`, and what the shared checks return. */
export interface ErrorDetail {
  code: ErrorCode;
  params?: ErrorParams;
}

/** The JSON body of an API error, as `$fetch` and the upload client parse it. */
export interface ApiErrorBody {
  message?: string;
  data?: { code?: unknown; params?: unknown };
}

const CODES: ReadonlySet<string> = new Set(ERROR_CODES);

export function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === 'string' && CODES.has(value);
}

/** The message key of a code: `errors.quota_reached`. Zod schemas use it as their message. */
export function errorKey(code: ErrorCode): `errors.${ErrorCode}` {
  return `errors.${code}`;
}

/** The code named by a message key (`errors.url_invalid`), or null for any other text. */
export function codeFromKey(message: string): ErrorCode | null {
  const code = message.startsWith('errors.') ? message.slice('errors.'.length) : null;
  return isErrorCode(code) ? code : null;
}

/**
 * Params formatted for a message in `locale`: durations and sizes in words (`Intl`), numbers with
 * the locale's digits, lists as the locale joins them. The server formats them in English for
 * `message`; the page in its own language. Values from a response are untrusted: anything else
 * becomes a string.
 */
export function formatErrorParams(params: Readonly<Record<string, unknown>> | undefined, locale: string) {
  const formatted: Record<string, string> = {};
  for (const [name, value] of Object.entries(params ?? {})) formatted[name] = formatErrorParam(name, value, locale);
  return formatted;
}

function formatErrorParam(name: string, value: unknown, locale: string): string {
  if (Array.isArray(value)) {
    return new Intl.ListFormat(locale, { type: 'unit', style: 'short' }).format(value.map(String));
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (name.endsWith('Ms')) return formatDurationMs(value, locale);
    if (name.endsWith('Bytes')) return formatBytes(value, locale);
    return new Intl.NumberFormat(locale).format(value);
  }
  return String(value);
}

/** Puts `values` into a message's `{name}` placeholders. One without a value stays as it is. */
export function fillPlaceholders(message: string, values: Readonly<Record<string, string>>): string {
  return message.replace(/\{(\w+)\}/g, (placeholder, name: string) =>
    Object.hasOwn(values, name) ? values[name]! : placeholder,
  );
}
