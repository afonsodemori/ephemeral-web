import {
  errorKey,
  formatErrorParams,
  isErrorCode,
  type ApiErrorBody,
  type ErrorDetail,
} from '#shared/utils/error-codes';

/** A form's own text for a status, for an error that carries no code; `default` for anything else. */
export type StatusFallbacks = Partial<Record<number, string>> & { default?: string };

/**
 * Error text in the page's language (#106, docs/specs/i18n.md, Error codes). The API's errors carry a
 * code (`data.code`) and plain params (`data.params`); the page translates them here.
 */
export function useErrorMessage() {
  const { t, locale } = useI18n();

  function translate(code: ErrorDetail['code'], params: Readonly<Record<string, unknown>> | undefined): string {
    return t(errorKey(code), formatErrorParams(params, locale.value));
  }

  /** A code and its params as text: for the form validation wrappers (app/utils/form-validation.ts). */
  function translateError({ code, params }: ErrorDetail): string {
    return translate(code, params);
  }

  /**
   * A caught `$fetch` or upload error (`UploadError`) as text:
   * 1. `errors.<code>` with its params, when the code has a key.
   * 2. Else the server's English `message`, when it sent a code this page doesn't know yet (a newer server).
   * 3. Else the form's own text for the status, or the common one (401, 403, 400): an error without a
   *    code, such as a 401 or a proxy's 413.
   * 4. Else `fallbacks.default`, or "Something went wrong".
   */
  function errorMessage(error: unknown, fallbacks: StatusFallbacks = {}): string {
    const { statusCode, data: body } = (error ?? {}) as { statusCode?: number; data?: ApiErrorBody };
    const code = body?.data?.code;
    if (isErrorCode(code)) {
      const params = body?.data?.params;
      return translate(code, params !== null && typeof params === 'object' ? (params as Record<string, unknown>) : {});
    }
    if (typeof code === 'string' && typeof body?.message === 'string' && body.message) return body.message;

    const byStatus: Partial<Record<number, string>> = {
      400: t('common.errors.checkFields'),
      401: t('common.errors.sessionExpired'),
      403: t('common.errors.notAllowed'),
      ...fallbacks,
    };
    const fallback = statusCode === undefined ? undefined : byStatus[statusCode];
    return fallback ?? fallbacks.default ?? t('common.errors.generic');
  }

  return { errorMessage, translateError };
}
