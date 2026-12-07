import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { translatedSchema, type ErrorTranslator } from '../../app/utils/form-validation';
import { createLinkSchema, LINK_URL_MAX } from '../../shared/schemas/link';
import { PASTE_MAX_BYTES, pasteSchema } from '../../shared/schemas/paste';
import { reportSchema } from '../../shared/schemas/report';
import { fillPlaceholders, formatErrorParams, type ErrorDetail } from '../../shared/utils/error-codes';

// The forms' validation wrapper (#106): the schemas' message keys become text in the page's language.

const linkSchema = createLinkSchema({
  appUrl: 'https://ephemeral.example.dev',
  shortUrl: 'https://fns.example',
  contentUrl: 'https://usercontent.example',
});

/** What useErrorMessage().translateError does, without vue-i18n: `errors.<code>` of a message file. */
function translatorFor(locale: string): ErrorTranslator {
  const url = new URL(`../../i18n/locales/${locale}.json`, import.meta.url);
  const errors = JSON.parse(readFileSync(url, 'utf8')).errors as Record<string, string>;
  return ({ code, params }) => fillPlaceholders(errors[code]!, formatErrorParams(params, locale));
}

/** Records what it was asked to translate. */
function spyTranslator() {
  const calls: ErrorDetail[] = [];
  const translate: ErrorTranslator = (detail) => {
    calls.push(detail);
    return `translated ${detail.code}`;
  };
  return { calls, translate };
}

/** The issues UForm gets, or the output on success. */
function validate(schema: { '~standard': { validate: (value: unknown) => unknown } }, value: unknown) {
  return schema['~standard'].validate(value) as {
    value?: unknown;
    issues?: { path: PropertyKey[]; message: string }[];
  };
}

describe('translatedSchema', () => {
  it('translates a message key, with the limit zod checked as a param', () => {
    const { calls, translate } = spyTranslator();

    const result = validate(translatedSchema(linkSchema, translate), {
      url: `https://e.com/${'a'.repeat(LINK_URL_MAX)}`,
    });

    expect(result.issues).toEqual([{ path: ['url'], message: 'translated too_long' }]);
    expect(calls).toEqual([{ code: 'too_long', params: { max: LINK_URL_MAX } }]);
  });

  it('passes a refinement’s own params', () => {
    const { calls, translate } = spyTranslator();

    validate(translatedSchema(pasteSchema, translate), { content: 'a'.repeat(PASTE_MAX_BYTES + 1) });

    expect(calls).toEqual([{ code: 'paste_too_large', params: { maxBytes: PASTE_MAX_BYTES } }]);
  });

  it('shows a message that is not a known key as it is', () => {
    const schema = z.object({ name: z.string().min(1, 'Plain text.'), other: z.string().min(1, 'errors.unknown') });
    const { calls, translate } = spyTranslator();

    expect(validate(translatedSchema(schema, translate), { name: '', other: '' }).issues).toEqual([
      { path: ['name'], message: 'Plain text.' },
      { path: ['other'], message: 'errors.unknown' },
    ]);
    expect(calls).toEqual([]);
  });

  it('gives UForm the schema’s output on success: trimmed, transformed, with defaults', () => {
    const { translate } = spyTranslator();

    expect(validate(translatedSchema(linkSchema, translate), { url: '  https://example.com ' })).toEqual({
      value: { url: 'https://example.com', expiry: '1w' },
    });
    expect(
      validate(translatedSchema(reportSchema, translate), {
        itemKey: 'https://fns.fyi/abc1234',
        reason: 'spam',
        details: 'x',
      }).value,
    ).toMatchObject({ itemKey: 'abc1234' });
  });

  it.each<[string, string, string]>([
    ['en-US', '', 'Enter a URL.'],
    ['en-US', `https://e.com/${'a'.repeat(LINK_URL_MAX)}`, 'At most 2,048 characters.'],
    ['es-ES', 'example.com', 'Escribe una URL válida.'],
    ['fr-FR', `https://e.com/${'a'.repeat(LINK_URL_MAX)}`, '2 048 caractères au maximum.'],
    ['el-GR', 'https://fns.example/x', 'Δεν επιτρέπονται σύνδεσμοι προς αυτόν τον ιστότοπο.'],
  ])('in %s, says why %j is refused', (locale, url, message) => {
    const issues = validate(translatedSchema(linkSchema, translatorFor(locale)), { url }).issues!;

    expect(issues[0]!.message.replace(/[\u00a0\u202f]/g, ' ')).toBe(message);
  });
});
