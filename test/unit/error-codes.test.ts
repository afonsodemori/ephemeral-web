import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { apiErrorMessage } from '../../server/utils/api-error-message';
import { LOCALES } from '../../shared/i18n/locales';
import {
  codeFromKey,
  ERROR_CODES,
  errorKey,
  fillPlaceholders,
  formatErrorParams,
  isErrorCode,
} from '../../shared/utils/error-codes';
import { EXECUTABLE_ZIP_ERROR, EXECUTABLE_ZIP_EXTENSIONS } from '../../shared/utils/files';
import { CUSTOM_KEY_CHARS_ERROR } from '../../shared/utils/keys';

// Error codes the page translates (#106, docs/specs/i18n.md, Error codes).

const LOCALES_DIR = new URL('../../i18n/locales/', import.meta.url);
const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;

function readErrors(code: string): Record<string, unknown> {
  return JSON.parse(readFileSync(new URL(`${code}.json`, LOCALES_DIR), 'utf8')).errors;
}

/** Intl separates with no-break spaces in some languages (French): compared as plain spaces. */
const plain = (text: string) => text.replace(/[\u00a0\u202f]/g, ' ');

describe('message files', () => {
  it.each(LOCALES.map(({ code }) => code))('%s has errors.<code> for every code, and nothing else', (locale) => {
    const errors = readErrors(locale);
    expect(Object.keys(errors).sort()).toEqual([...ERROR_CODES].sort());
    for (const code of ERROR_CODES) expect(typeof errors[code], code).toBe('string');
  });

  // The server fills them in without vue-i18n (apiErrorMessage()): plain `{name}` placeholders only.
  it.each(LOCALES.map(({ code }) => code))('%s errors.* use only {name} placeholders', (locale) => {
    for (const [code, message] of Object.entries(readErrors(locale))) {
      expect(message, code).not.toMatch(/[@|$]/);
      expect(String(message).replace(/\{\w+\}/g, ''), code).not.toMatch(/[{}]/);
    }
  });
});

describe('codes and keys', () => {
  it('turns a code into its key and back', () => {
    for (const code of ERROR_CODES) expect(codeFromKey(errorKey(code))).toBe(code);
  });

  it.each(['errors.nope', 'quota_reached', 'Enter a URL.', '', 'errors.'])('finds no code in %j', (message) => {
    expect(codeFromKey(message)).toBeNull();
  });

  it('knows its own codes only', () => {
    expect(isErrorCode('quota_reached')).toBe(true);
    for (const value of ['QUOTA_REACHED', 'errors.quota_reached', 42, null, undefined]) {
      expect(isErrorCode(value)).toBe(false);
    }
  });
});

describe('formatErrorParams', () => {
  it('formats durations, sizes, numbers and lists in the locale', () => {
    const params = { maxMs: 7 * DAY_MS, maxBytes: 20 * 1024 * 1024, max: 2048, extensions: ['.apk', '.exe'] };

    expect(formatErrorParams(params, 'en-US')).toEqual({
      maxMs: '7 days',
      maxBytes: '20 MB',
      max: '2,048',
      extensions: '.apk, .exe',
    });
    expect(Object.values(formatErrorParams(params, 'fr-FR')).map(plain)).toEqual([
      '7 jours',
      '20 Mo',
      '2 048',
      '.apk et .exe',
    ]);
  });

  it('turns anything else a response may hold into a string', () => {
    expect(formatErrorParams({ name: 'x', weird: { a: 1 }, none: null }, 'en-US')).toEqual({
      name: 'x',
      weird: '[object Object]',
      none: 'null',
    });
    expect(formatErrorParams(undefined, 'en-US')).toEqual({});
  });
});

describe('fillPlaceholders', () => {
  it('fills the placeholders it has values for, and leaves the others', () => {
    expect(fillPlaceholders('At most {max}, {min} or {other}.', { max: '3', min: '1' })).toBe(
      'At most 3, 1 or {other}.',
    );
  });
});

// The English `message` next to each code. The response's shape (status, message, data) is in the e2e tests.
describe('apiErrorMessage', () => {
  it('builds the English message with its params, formatted in English', () => {
    expect(apiErrorMessage('quota_reached', { limit: 100, windowMs: DAY_MS })).toBe(
      'Quota reached: at most 100 items per 24 hours.',
    );
    expect(apiErrorMessage('storage_full')).toBe('Storage is full. Try again later.');
  });

  // API clients see the messages they saw before codes (#106).
  it.each([
    ['expiry_too_long', { maxMs: 7 * DAY_MS }, 'Content can expire in at most 7 days.'],
    [
      'expiry_out_of_range',
      { minMs: 30 * MINUTE_MS, maxMs: 365 * DAY_MS },
      'Choose a time between 30 minutes and 1 year from now.',
    ],
    ['custom_key_too_short', { min: 6 }, 'At least 6 characters.'],
    ['custom_key_required', undefined, 'Enter a short URL.'],
    ['custom_key_chars', CUSTOM_KEY_CHARS_ERROR.params, 'Use only letters, digits, - and _ (at most 32).'],
    ['expiry_never_not_allowed', undefined, 'Permanent content is not allowed.'],
  ] as const)('keeps the English of %s', (code, params, message) => {
    expect(apiErrorMessage(code, params)).toBe(message);
  });

  it('lists every refused zip extension, as before', () => {
    expect(apiErrorMessage(EXECUTABLE_ZIP_ERROR.code, EXECUTABLE_ZIP_ERROR.params)).toBe(
      `Zip files with these extensions aren't accepted, because they would download as apps, scripts or web pages: ${EXECUTABLE_ZIP_EXTENSIONS.map((extension) => `.${extension}`).join(', ')}.`,
    );
  });
});
