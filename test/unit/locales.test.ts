import { readdirSync, readFileSync } from 'node:fs';
import * as uiLocales from '@nuxt/ui/locale';
import { describe, expect, it } from 'vitest';
import { DEFAULT_LOCALE, isLocale, LOCALES, pickLocale, type LocaleCode } from '../../shared/i18n/locales';
import { OTHER } from '../../shared/media-metadata/common';
import { metadataRows, type MediaMetadata } from '../../shared/media-metadata';
import { CUSTOM_KEY_MIN_USER, KEY_PATTERN } from '../../shared/utils/keys';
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

// The rules of docs/specs/i18n-style.md that a test can check (§13): order, typography, the pt-BR
// brand, the example key, untranslated strings. Register, verb forms and the glossary are the review's.
describe('message style', () => {
  const english = flatten(readMessages(DEFAULT_LOCALE));
  const codes = LOCALES.map(({ code }) => code);
  /** A message's prose: without its placeholders and URLs (the URL field's example). */
  const prose = (message: string) => message.replace(/\{\w+\}/g, '').replace(/\w+:\/\/\S+/g, '');

  it.each(codes)('%s keeps the keys in the order of en-US.json', (code) => {
    expect([...flatten(readMessages(code)).keys()]).toEqual([...english.keys()]);
  });

  it.each(codes)('%s writes … and no straight double quotes or stray spaces', (code) => {
    for (const [key, message] of flatten(readMessages(code))) {
      expect(message, key).not.toContain('...');
      expect(message, key).not.toContain('"');
      expect(message, key).toBe(message.trim());
      expect(message, key).not.toMatch(/ {2}/);
    }
  });

  it('en-US keeps ASCII apostrophes (its errors.* are also the API’s English)', () => {
    for (const [key, message] of english) expect(message, key).not.toContain('’');
  });

  it.each(['fr-FR', 'it-IT', 'ca-ES'])('%s writes typographic apostrophes (’)', (code) => {
    for (const [key, message] of flatten(readMessages(code))) expect(message, key).not.toContain("'");
  });

  it('fr-FR puts a no-break space (U+00A0) before : ; ! ?', () => {
    for (const [key, message] of flatten(readMessages('fr-FR')))
      for (const [, before] of prose(message).matchAll(/(.)[:;!?]/g)) expect(before, `${key}: ${message}`).toBe(' ');
  });

  it('es-ES opens every question and exclamation (¿…?, ¡…!)', () => {
    for (const [key, message] of flatten(readMessages('es-ES'))) {
      expect(message.split('¿').length, key).toBe(message.split('?').length);
      expect(message.split('¡').length, key).toBe(message.split('!').length);
    }
  });

  it('el-GR asks with ; and spells Greek words in Greek letters only', () => {
    for (const [key, message] of flatten(readMessages('el-GR'))) {
      expect(message, key).not.toMatch(/[?;]/);
      for (const word of prose(message).split(/[^\p{L}]+/u))
        expect(/[A-Za-z]/.test(word) && /\p{Script=Greek}/u.test(word), `${key}: ${word}`).toBe(false);
    }
  });

  it('ca-ES writes the ela geminada with a middle dot (l·l)', () => {
    for (const [key, message] of flatten(readMessages('ca-ES'))) expect(prose(message), key).not.toMatch(/l\.l|[ŀĿ]/i);
  });

  // The owner's call (§5): "em Ephemeral", never "no Ephemeral". Google keeps its own ("com o Google").
  it('pt-BR puts no article before Ephemeral, in the messages and in the legal pages', () => {
    const article = /(?<!\p{L})(?:o|do|no|pelo|ao|à|da|na|pela)\s+Ephemeral\b/iu;
    for (const [key, message] of flatten(readMessages('pt-BR'))) expect(message, key).not.toMatch(article);
    for (const name of ['Terms.vue', 'Privacy.vue'])
      expect(readFileSync(new URL(`pt-BR/${name}`, LEGAL_DIR), 'utf8'), name).not.toMatch(article);
  });

  it.each(codes)('%s shows a key a user could choose as the custom key example', (code) => {
    const example = flatten(readMessages(code)).get('customKey.placeholder')!;
    expect(KEY_PATTERN.test(example) && example.length >= CUSTOM_KEY_MIN_USER, example).toBe(true);
  });

  /** Values that stay as in English: loanwords, format and brand names, words spelled alike (§12). */
  const SAME_AS_ENGLISH: Record<Exclude<LocaleCode, 'en-US'>, string[]> = {
    'es-ES': [
      ...['metadata.copyright', 'metadata.software', 'metadata.other.iptc', 'metadata.other.xmp'],
      ...['pasteForm.markdown', 'report.reasons.malware', 'report.reasons.spam', 'view.download.original'],
    ],
    'pt-BR': [
      ...['common.kind.link', 'view.seo.title.link', 'metadata.software', 'metadata.other.iptc', 'metadata.other.xmp'],
      ...['pasteForm.markdown', 'report.reasons.malware', 'report.reasons.spam', 'view.download.original'],
    ],
    'it-IT': [
      ...['common.kind.file', 'common.kind.link', 'view.seo.title.file', 'view.seo.title.link', 'view.video.format'],
      ...['common.password', 'footer.privacy', 'layout.account', 'pasteForm.markdown'],
      ...['metadata.album', 'metadata.copyright', 'metadata.software', 'metadata.other.iptc', 'metadata.other.xmp'],
      ...['report.reasons.malware', 'report.reasons.spam'],
    ],
    'fr-FR': [
      ...['metadata.album', 'metadata.copyright', 'metadata.date', 'metadata.description'],
      ...['metadata.other.iptc', 'metadata.other.xmp', 'pasteForm.markdown', 'report.reasons.spam'],
      ...['view.archive.other', 'view.download.original'],
    ],
    'ca-ES': [
      'metadata.copyright',
      'metadata.other.iptc',
      'metadata.other.xmp',
      'pasteForm.markdown',
      'view.download.original',
    ],
    'el-GR': ['metadata.other.iptc', 'metadata.other.xmp', 'pasteForm.markdown'],
  };

  it.each(Object.entries(SAME_AS_ENGLISH))('%s translates every message but the listed ones', (code, listed) => {
    const same = [...flatten(readMessages(code))].filter(([key, message]) => message === english.get(key));
    expect(same.map(([key]) => key).sort()).toEqual([...listed].sort());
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
