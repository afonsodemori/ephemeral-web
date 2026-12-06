import { describe, expect, it } from 'vitest';
import {
  contentDisposition,
  detectFileType,
  detectTextFile,
  downloadName,
  sanitizeFileName,
  servedType,
} from '../../server/utils/file-types';
import { avif, gif, jpeg, pdf, png, webp } from '../helpers/files';

const bytes = (text: string) => new TextEncoder().encode(text);

describe('detectFileType', () => {
  it.each([
    ['PNG', png(), 'image/png', 'png'],
    ['JPEG', jpeg(), 'image/jpeg', 'jpg'],
    ['GIF89a', gif(), 'image/gif', 'gif'],
    ['GIF87a', bytes('GIF87a\x01\x00\x01\x00'), 'image/gif', 'gif'],
    ['WebP', webp(), 'image/webp', 'webp'],
    ['AVIF by major brand', avif(), 'image/avif', 'avif'],
    ['AVIF by a compatible brand', avif('mif1', ['miaf', 'avif']), 'image/avif', 'avif'],
    ['AVIF sequence (avis)', avif('msf1', ['avis']), 'image/avif', 'avif'],
  ])('detects %s', (_, head, mime, extension) => {
    expect(detectFileType(head)).toEqual({ class: 'image', mime, extension });
  });

  it.each([
    ['%PDF-1.7', bytes('%PDF-1.7\n')],
    ['a whole minimal PDF', pdf()],
  ])('detects a PDF (%s)', (_, head) => {
    expect(detectFileType(head)).toEqual({ class: 'pdf', mime: 'application/pdf', extension: 'pdf' });
  });

  it.each([
    ['a PE executable', bytes('MZ\x90\x00\x03\x00\x00\x00')],
    ['an SVG', bytes('<svg xmlns="http://www.w3.org/2000/svg"></svg>')],
    ['an SVG with an XML declaration', bytes('<?xml version="1.0"?><svg></svg>')],
    ['an HTML page', bytes('<!DOCTYPE html><html></html>')],
    ['PDF without its dash', bytes('%PDF1.7\n')],
    ['plain text', bytes('hello world')],
    ['empty input', new Uint8Array()],
    ['a truncated JPEG', jpeg().subarray(0, 2)],
    ['a truncated PNG', png().subarray(0, 7)],
    ['RIFF without WEBP (WAV)', bytes('RIFF\x24\x00\x00\x00WAVEfmt ')],
    ['a truncated WebP', webp().subarray(0, 10)],
    ['an MP4 (ftyp without an AVIF brand)', avif('isom', ['isom', 'mp41'])],
    ['an AVIF brand past the end of the ftyp box', Buffer.concat([avif('mif1', []), bytes('avif')])],
    ['a truncated ftyp box', avif().subarray(0, 10)],
  ])('rejects %s', (_, head) => {
    expect(detectFileType(head)).toBeNull();
  });
});

describe('detectTextFile', () => {
  const text = (extension: string) => ({ class: 'text', mime: 'text/plain', extension });

  it.each([
    ['notes.txt', 'Olá, mundo 😀\n', 'txt'],
    ['README.md', '# Title\n\nSome *text*.\n', 'md'],
    ['notes.markdown', '# Title\n', 'markdown'],
    ['data.csv', 'a,b\n1,2\n', 'csv'],
    ['data.tsv', 'a\tb\n1\t2\n', 'tsv'],
    ['config.json', '{"a": 1}\n', 'json'],
    ['server.log', '2026-12-06 started\n', 'log'],
    ['NOTES.TXT', 'shouting\n', 'txt'],
    ['empty.txt', '', 'txt'],
  ])('accepts UTF-8 %s as text with its own extension', (name, content, extension) => {
    expect(detectTextFile(bytes(content), name)).toEqual(text(extension));
  });

  it('accepts a UTF-8 BOM', () => {
    const withBom = new Uint8Array([0xef, 0xbb, 0xbf, ...bytes('hello\n')]);
    expect(detectTextFile(withBom, 'notes.txt')).toEqual(text('txt'));
  });

  it.each([
    ['a lone 0xFF', new Uint8Array([...bytes('hello '), 0xff, ...bytes(' world')])],
    ['a truncated multi-byte character', bytes('café').subarray(0, 4)],
    ['a NUL byte', bytes('hello\u0000world')],
    ['a UTF-16 file', new Uint8Array([0xff, 0xfe, 0x68, 0x00, 0x69, 0x00])],
  ])('refuses %s', (_, content) => {
    expect(detectTextFile(content, 'notes.txt')).toBeNull();
  });

  it.each([
    ['page.html', '<!DOCTYPE html><html></html>'],
    ['icon.svg', '<svg xmlns="http://www.w3.org/2000/svg"></svg>'],
    ['feed.xml', '<?xml version="1.0"?><feed/>'],
    ['app.js', 'alert(1)'],
    ['notes', 'no extension'],
    ['.txt', 'a leading dot is no extension'],
    ['notes.txt.html', '<p>last extension wins</p>'],
  ])('refuses valid UTF-8 named %s', (name, content) => {
    expect(detectTextFile(bytes(content), name)).toBeNull();
  });
});

describe('servedType', () => {
  it('serves text as UTF-8 plain text under its own extension', () => {
    const type = { class: 'text', mime: 'text/plain', extension: 'txt' } as const;
    expect(servedType(type, 'notes.md')).toEqual({ contentType: 'text/plain; charset=utf-8', extension: 'md' });
    expect(servedType(type, 'DATA.CSV')).toEqual({ contentType: 'text/plain; charset=utf-8', extension: 'csv' });
  });

  it('serves everything else under its canonical type and extension', () => {
    const type = { class: 'pdf', mime: 'application/pdf', extension: 'pdf' } as const;
    expect(servedType(type, 'report.txt')).toEqual({ contentType: 'application/pdf', extension: 'pdf' });
  });
});

describe('sanitizeFileName', () => {
  it.each([
    ['a plain name', 'photo.png', 'photo.png'],
    ['a Unix path', '/home/me/photos/cat.jpg', 'cat.jpg'],
    ['a Windows path', 'C:\\Users\\me\\cat.jpg', 'cat.jpg'],
    ['a relative path', '../../etc/passwd', 'passwd'],
    ['control characters', 'ca\u0000t\r\n.\u0007jpg', 'cat.jpg'],
    ['surrounding whitespace', '  cat.jpg \t', 'cat.jpg'],
    ['an empty name', '', 'file'],
    ['only a path', 'photos/', 'file'],
    ['only control characters and spaces', ' \u0001 ', 'file'],
    ['non-ASCII', 'café 😀.png', 'café 😀.png'],
  ])('keeps %s safe', (_, name, expected) => {
    expect(sanitizeFileName(name)).toBe(expected);
  });

  it('cuts a long multi-byte name at 255 bytes, between characters', () => {
    // 100 × '€' (3 bytes each) = 300 bytes.
    const result = sanitizeFileName('€'.repeat(100));

    expect(result).toBe('€'.repeat(85));
    expect(new TextEncoder().encode(result).length).toBe(255);
  });

  it('never splits a 4-byte character', () => {
    // 64 × 4 bytes = 256 bytes: the last emoji doesn't fit.
    const result = sanitizeFileName('😀'.repeat(64));

    expect(result).toBe('😀'.repeat(63));
    expect(new TextEncoder().encode(result).length).toBe(252);
  });
});

describe('downloadName', () => {
  it.each([
    ['swaps the extension', 'photo.png', 'jpg', 'photo.jpg'],
    ['replaces only the last extension', 'archive.tar.png', 'jpg', 'archive.tar.jpg'],
    ['adds one when there is none', 'photo', 'png', 'photo.png'],
    ['keeps the right one', 'photo.png', 'png', 'photo.png'],
    ['treats a leading dot as part of the name', '.hidden', 'gif', '.hidden.gif'],
  ])('%s', (_, name, extension, expected) => {
    expect(downloadName(name, extension)).toBe(expected);
  });
});

describe('contentDisposition', () => {
  it('sends an ASCII name as is, twice', () => {
    expect(contentDisposition('photo.jpg', 'inline')).toBe(`inline; filename="photo.jpg"; filename*=UTF-8''photo.jpg`);
  });

  it('builds an ASCII fallback and the UTF-8 name for non-ASCII', () => {
    expect(contentDisposition('café 😀.png', 'attachment')).toBe(
      `attachment; filename="cafe _.png"; filename*=UTF-8''caf%C3%A9%20%F0%9F%98%80.png`,
    );
  });

  it('escapes quotes, backslashes and characters RFC 5987 reserves', () => {
    expect(contentDisposition(`it's "a" (b)*\\.gif`, 'inline')).toBe(
      `inline; filename="it's _a_ (b)*_.gif"; filename*=UTF-8''it%27s%20%22a%22%20%28b%29%2A%5C.gif`,
    );
  });
});
