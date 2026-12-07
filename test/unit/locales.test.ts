import { readdirSync, readFileSync } from 'node:fs';
import * as uiLocales from '@nuxt/ui/locale';
import { describe, expect, it } from 'vitest';
import { DEFAULT_LOCALE, isLocale, LOCALES, pickLocale, type LocaleCode } from '../../shared/i18n/locales';

const LOCALES_DIR = new URL('../../i18n/locales/', import.meta.url);
const FLAGS_DIR = new URL('../../public/flags/', import.meta.url);

type Messages = { [key: string]: string | Messages };

function readMessages(code: string): Messages {
  return JSON.parse(readFileSync(new URL(`${code}.json`, LOCALES_DIR), 'utf8')) as Messages;
}

/** Every leaf as a dotted key → its string. */
function flatten(messages: Messages, prefix = ''): Map<string, string> {
  const entries = new Map<string, string>();
  for (const [key, value] of Object.entries(messages)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') entries.set(path, value);
    else for (const entry of flatten(value, path)) entries.set(...entry);
  }
  return entries;
}

const placeholders = (message: string) => [...message.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('pickLocale', () => {
  it.each<[string | undefined, LocaleCode]>([
    [undefined, 'en-US'],
    ['', 'en-US'],
    ['*', 'en-US'],
    ['de-DE', 'en-US'],
    ['garbage;;', 'en-US'],
    ['en-GB', 'en-US'],
    ['pt-BR,pt;q=0.9', 'pt-BR'],
    ['pt-PT', 'pt-BR'],
    ['es-MX', 'es-ES'],
    ['fr-CA,en;q=0.5', 'fr-FR'],
    ['FR', 'fr-FR'],
    ['it-CH', 'it-IT'],
    ['ca', 'ca-ES'],
    ['ca-ES-valencia,es;q=0.8', 'ca-ES'],
    ['el', 'el-GR'],
    ['el-GR', 'el-GR'],
    ['de-DE,el;q=0.5', 'el-GR'],
    ['de-DE,fr;q=0.8,en;q=0.5', 'fr-FR'],
    ['en;q=0.5,es;q=0.9', 'es-ES'],
    ['fr;q=0,es', 'es-ES'],
    ['fr;q=abc,it', 'it-IT'],
  ])('%j → %s', (header, locale) => {
    expect(pickLocale(header)).toBe(locale);
  });
});

describe('LOCALES', () => {
  it('starts with the default, English', () => {
    expect(DEFAULT_LOCALE).toBe('en-US');
    expect(LOCALES[0].code).toBe(DEFAULT_LOCALE);
  });

  it('knows its own codes only', () => {
    for (const { code } of LOCALES) expect(isLocale(code)).toBe(true);
    for (const value of ['en', 'pt', 'xx', 'EN-US', '', null, undefined]) expect(isLocale(value)).toBe(false);
  });

  it('has one locale per primary language', () => {
    const languages = LOCALES.map(({ code }) => code.split('-')[0]);
    expect(new Set(languages).size).toBe(languages.length);
  });

  // Nuxt UI loads its own locale for the current code: the whole code (`pt_br`), else the primary subtag.
  // A Record, so a new locale without a row fails the typecheck.
  const NUXT_UI_LOCALE: Record<LocaleCode, string> = {
    'en-US': 'en',
    'es-ES': 'es',
    'pt-BR': 'pt_br',
    'it-IT': 'it',
    'fr-FR': 'fr',
    'ca-ES': 'ca',
    'el-GR': 'el',
  };

  it.each(Object.entries(NUXT_UI_LOCALE))('%s has Nuxt UI’s %s locale', (code, key) => {
    const ui: Record<string, unknown> = uiLocales;
    const match = [code.toLowerCase().replace('-', '_'), code.split('-')[0]!].find((candidate) => candidate in ui);

    expect(match).toBe(key);
  });

  it('matches the message files in i18n/locales/ one to one', () => {
    const files = readdirSync(LOCALES_DIR).filter((name) => name.endsWith('.json'));
    expect(files.sort()).toEqual(LOCALES.map(({ code }) => `${code}.json`).sort());
  });

  it('matches the flags in public/flags/ one to one (the language select)', () => {
    expect(readdirSync(FLAGS_DIR).sort()).toEqual(LOCALES.map(({ code }) => `${code}.svg`).sort());
  });
});

describe('message files', () => {
  const english = flatten(readMessages(DEFAULT_LOCALE));

  it.each(LOCALES.map(({ code }) => code))('%s has exactly the keys of en-US.json', (code) => {
    expect([...flatten(readMessages(code)).keys()].sort()).toEqual([...english.keys()].sort());
  });

  it.each(LOCALES.map(({ code }) => code))('%s keeps the placeholders of each English string', (code) => {
    for (const [key, message] of flatten(readMessages(code))) {
      expect(placeholders(message), key).toEqual(placeholders(english.get(key)!));
      expect(message.trim(), key).not.toBe('');
    }
  });

  it.each(LOCALES.map(({ code }) => code))('%s statusPage.* has no message syntax (read raw)', (code) => {
    const statusPage = readMessages(code).statusPage as Messages;
    for (const [key, message] of flatten(statusPage, 'statusPage')) expect(message, key).not.toMatch(/[{}@|]/);
  });
});
