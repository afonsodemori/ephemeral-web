import enUS from '../../i18n/locales/en-US.json';
import { fillPlaceholders, formatErrorParams, type ErrorCode, type ErrorParams } from '../../shared/utils/error-codes';

// The English `message` of an API error (#106): apiError() (./api-error.ts) sends it next to the code.
// Pure, with relative imports only, so unit tests can import it.

/** The English text of each code: `errors.*` from the app's English messages, the only English source. */
const ENGLISH: Record<ErrorCode, string> = enUS.errors;

/** A code's English text with its params put in, formatted in English: "Quota reached: at most 100 items per 24 hours." */
export function apiErrorMessage(code: ErrorCode, params?: ErrorParams): string {
  return fillPlaceholders(ENGLISH[code], formatErrorParams(params, 'en-US'));
}
