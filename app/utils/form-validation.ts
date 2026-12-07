// Form validation with translated messages (#106, docs/specs/i18n.md, Error codes). The shared
// schemas' messages are `errors.*` keys; this turns them into text in the page's language.
// Plain module with relative imports, so unit tests run it as it is: the page passes its
// translator, useErrorMessage().translateError.

import type { z } from 'zod';
import { codeFromKey, type ErrorDetail, type ErrorParams } from '../../shared/utils/error-codes';

/** A code and its params as text in the page's language: useErrorMessage().translateError. */
export type ErrorTranslator = (detail: ErrorDetail) => string;

/** What UForm's `:schema` takes: a Standard Schema (standardschema.dev), as zod's own schemas are. */
export interface TranslatedSchema<Input, Output> {
  readonly '~standard': {
    readonly version: 1;
    readonly vendor: string;
    readonly validate: (
      value: unknown,
    ) => { value: Output; issues?: undefined } | { issues: { message: string; path: PropertyKey[] }[] };
    readonly types?: { readonly input: Input; readonly output: Output };
  };
}

/**
 * The params of an issue's message: the limit zod checked (`min` for `.min()`, `max` for `.max()`),
 * and a refinement's own `params` (`maxBytes`). Both come from the constants the schema uses.
 */
function issueParams(issue: z.core.$ZodIssue): ErrorParams {
  const params: ErrorParams = {};
  if (issue.code === 'too_small') params.min = Number(issue.minimum);
  if (issue.code === 'too_big') params.max = Number(issue.maximum);
  if (issue.code === 'custom' && issue.params) Object.assign(params, issue.params);
  return params;
}

/** An issue's message, translated when it's an `errors.*` key. Any other message is shown as it is. */
export function issueMessage(issue: z.core.$ZodIssue, translate: ErrorTranslator): string {
  const code = codeFromKey(issue.message);
  return code ? translate({ code, params: issueParams(issue) }) : issue.message;
}

/**
 * `schema` for UForm's `:schema`, its messages translated: runs `schema.safeParse` and translates
 * each issue's message key. A Standard Schema rather than a `validate` function, so the submit
 * event still gets the schema's output (trimmed fields, the report's extracted key, defaults).
 * Messages are translated when the form validates, in the language of that moment.
 */
export function translatedSchema<S extends z.ZodType>(
  schema: S,
  translate: ErrorTranslator,
): TranslatedSchema<z.input<S>, z.output<S>> {
  return {
    '~standard': {
      version: 1,
      vendor: 'ephemeral',
      validate(value) {
        const result = schema.safeParse(value);
        if (result.success) return { value: result.data };
        return {
          issues: result.error.issues.map((issue) => ({ path: issue.path, message: issueMessage(issue, translate) })),
        };
      },
    },
  };
}
