import type { ErrorCode, ErrorDetail, ErrorParams } from '../../shared/utils/error-codes';
import { apiErrorMessage } from './api-error-message';

// User-facing API errors (#106, docs/specs/i18n.md, Error codes). The response stays
// language-neutral: English `message` for API clients and logs, plus `data: { code, params? }`,
// which the page translates. The server never reads the request's language.

/**
 * The error for a user-facing refusal, to `throw` (or hand to a stream's callback):
 * `createError({ status, message, data: { code, params } })`, `message` in English (apiErrorMessage()).
 * A route may add its own fields to `data`, next to the code.
 */
export function apiError(status: number, code: ErrorCode, params?: ErrorParams) {
  const data: ErrorDetail & Record<string, unknown> = params ? { code, params } : { code };
  return createError({ status, message: apiErrorMessage(code, params), data });
}
