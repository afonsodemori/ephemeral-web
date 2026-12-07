import { readdirSync, readFileSync } from 'node:fs';
import * as uiLocales from '@nuxt/ui/locale';
import { describe, expect, it } from 'vitest';
import { DEFAULT_LOCALE, isLocale, LOCALES, pickLocale, type LocaleCode } from '../../shared/i18n/locales';
import { OTHER } from '../../shared/media-metadata/common';
import { metadataRows, type MediaMetadata } from '../../shared/media-metadata';
import { UNSUPPORTED_FILE_MESSAGE } from '../../shared/utils/files';
import { legalCountry, legalLastUpdated } from '../../shared/utils/legal';

const LOCALES_DIR = new URL('../../i18n/locales/', import.meta.url);
const FLAGS_DIR = new URL('../../public/flags/', import.meta.url);
const LEGAL_DIR = new URL('../../app/legal/', import.meta.url);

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

  // vue-i18n reads `@` (linked messages), `|` (plurals) and `$` specially, and `{…}` as a placeholder.
  it.each(LOCALES.map(({ code }) => code))('%s uses no message syntax but {placeholders}', (code) => {
    for (const [key, message] of flatten(readMessages(code))) {
      expect(message, key).not.toMatch(/[@|$]/);
      expect(message.replace(/\{\w+\}/g, ''), key).not.toMatch(/[{}]/);
    }
  });

  it.each(LOCALES.map(({ code }) => code))('%s statusPage.* has no message syntax (read raw)', (code) => {
    const statusPage = readMessages(code).statusPage as Messages;
    for (const [key, message] of flatten(statusPage, 'statusPage')) expect(message, key).not.toMatch(/[{}@|]/);
  });
});

describe('keys named in shared code', () => {
  const english = flatten(readMessages(DEFAULT_LOCALE));

  it('has every label of the Privacy check', () => {
    const everything: MediaMetadata = {
      location: { latitude: 1, longitude: 2, altitude: 3 },
      place: 'x',
      date: 'x',
      camera: 'x',
      lens: 'x',
      serialNumber: 'x',
      owner: 'x',
      title: 'x',
      artist: 'x',
      album: 'x',
      description: 'x',
      comment: 'x',
      copyright: 'x',
      software: 'x',
      coverArt: true,
      other: Object.values(OTHER),
    };
    const keys = metadataRows(everything).flatMap((row) => [row.label, ...('valueKeys' in row ? row.valueKeys : [])]);

    expect(keys).toHaveLength(16 + 1 + Object.values(OTHER).length);
    for (const key of keys) expect(english.has(key), key).toBe(true);
  });

  // The File tab says it in the visitor's language when the browser refuses a file; the server's 415 is English (#106).
  it('says what the server says for an unsupported file type, in English', () => {
    expect(english.get('fileForm.errors.unsupported')).toBe(UNSUPPORTED_FILE_MESSAGE);
  });
});

describe('legal pages', () => {
  // Every language has its own Terms of Use and Privacy Policy (docs/specs/i18n.md, Legal pages).
  it('has both texts for each locale in app/legal/, and nothing else', () => {
    const dirs = readdirSync(LEGAL_DIR).sort();
    expect(dirs).toEqual(LOCALES.map(({ code }) => code).sort());
    for (const code of dirs)
      expect(readdirSync(new URL(`${code}/`, LEGAL_DIR)).sort(), code).toEqual(['Privacy.vue', 'Terms.vue']);
  });

  it('names the operator’s country in each language', () => {
    expect(legalCountry('en-US')).toBe('Spain');
    expect(legalCountry('fr-FR')).toBe('Espagne');
    expect(legalCountry('el-GR')).toBe('Ισπανία');
  });

  it('shows the last update as a calendar date, whatever the time zone', () => {
    expect(legalLastUpdated('en-US')).toMatch(/^[A-Z][a-z]+ \d{1,2}, \d{4}$/);
    expect(legalLastUpdated('es-ES')).toMatch(/^\d{1,2} de [a-z]+ de \d{4}$/);
  });
});
