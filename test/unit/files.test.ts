import { describe, expect, it } from 'vitest';
import { fileSchema } from '../../shared/schemas/file';
import {
  FILE_ACCEPT,
  MAX_FILE_BYTES,
  capFor,
  classForMime,
  fileClassFor,
  formatBytes,
  textExtension,
  videoFormatLabel,
} from '../../shared/utils/files';

describe('formatBytes', () => {
  /** Intl separates with no-break spaces (U+00A0, U+202F in French): compared as plain spaces. */
  const plain = (text: string) => text.replace(/[\u00a0\u202f]/g, ' ');

  // English is the default (the server's logs and emails). CLDR's English short units: `kB`, bytes spelled out.
  it.each([
    [0, '0 bytes'],
    [1, '1 byte'],
    [1023, '1,023 bytes'],
    [1024, '1 kB'],
    [1536, '1.5 kB'],
    [100 * 1024, '100 kB'],
    [20 * 1024 * 1024, '20 MB'],
    [2.25 * 1024 ** 3, '2.3 GB'],
    // One decimal under 10, rounding up to the next whole number.
    [9.96 * 1024, '10 kB'],
    [10.4 * 1024, '10 kB'],
    // Rounding up to 1024 moves to the next unit.
    [1024 * 1024 - 1, '1 MB'],
    [1024 * 1024, '1 MB'],
    [1024 ** 3 - 1, '1 GB'],
    // GB is the largest unit.
    [2048 * 1024 ** 3, '2,048 GB'],
  ])('%i bytes → %s', (bytes, expected) => {
    expect(formatBytes(bytes)).toBe(expected);
    expect(formatBytes(bytes, 'en-US')).toBe(expected);
  });

  // Same steps and rounding, in French words and numbers: octets, ko, Mo, Go and a decimal comma.
  it.each([
    [0, '0 octet'],
    [1023, '1 023 octets'],
    [1024, '1 ko'],
    [1536, '1,5 ko'],
    [100 * 1024, '100 ko'],
    [20 * 1024 * 1024, '20 Mo'],
    [2.25 * 1024 ** 3, '2,3 Go'],
    [1024 * 1024 - 1, '1 Mo'],
  ])('%i bytes → %s in fr-FR', (bytes, expected) => {
    expect(plain(formatBytes(bytes, 'fr-FR'))).toBe(expected);
  });
});

describe('classForMime', () => {
  it.each(['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif', 'IMAGE/PNG'])(
    '%s is an image',
    (mime) => {
      expect(classForMime(mime)).toBe('image');
    },
  );

  it('application/pdf is a pdf', () => {
    expect(classForMime('application/pdf')).toBe('pdf');
  });

  it.each(['video/mp4', 'video/webm'])('%s is a video', (mime) => {
    expect(classForMime(mime)).toBe('video');
  });

  it.each([
    'audio/mpeg',
    'audio/mp3',
    'audio/mp4',
    'audio/x-m4a',
    'audio/ogg',
    'audio/opus',
    'audio/wav',
    'audio/x-wav',
    'audio/flac',
    'audio/x-flac',
  ])('%s is audio', (mime) => {
    expect(classForMime(mime)).toBe('audio');
  });

  it.each([
    'video/mp4',
    'video/webm',
    'video/quicktime',
    'video/x-matroska',
    'video/x-msvideo',
    'video/avi',
    'video/3gpp',
    'video/3gpp2',
  ])('%s is video (#77)', (mime) => {
    expect(classForMime(mime)).toBe('video');
  });

  it.each(['text/plain', 'text/markdown', 'text/csv', 'text/tab-separated-values', 'application/json'])(
    '%s is text',
    (mime) => {
      expect(classForMime(mime)).toBe('text');
    },
  );

  it.each([
    'image/svg+xml',
    'text/html',
    'text/xml',
    'text/javascript',
    'application/octet-stream',
    'image/heic',
    'audio/aac',
    'audio/midi',
    'audio/aiff',
    '',
  ])('%s has no class', (mime) => {
    expect(classForMime(mime)).toBeUndefined();
  });
});

describe('textExtension', () => {
  it.each([
    ['notes.txt', 'txt'],
    ['README.MD', 'md'],
    ['archive.tar.log', 'log'],
    ['page.html', undefined],
    ['notes', undefined],
    ['.txt', undefined],
    ['notes.', undefined],
  ])('%s → %s', (name, expected) => {
    expect(textExtension(name)).toBe(expected);
  });
});

describe('fileClassFor', () => {
  it('prefers the browser type, then the text extension', () => {
    expect(fileClassFor('image/png', 'photo.txt')).toBe('image');
    expect(fileClassFor('', 'server.log')).toBe('text');
    expect(fileClassFor('application/octet-stream', 'data.tsv')).toBe('text');
    expect(fileClassFor('', 'page.html')).toBeUndefined();
  });
});

describe('capFor', () => {
  it.each([
    ['image/png', 'photo.png', 20],
    ['application/pdf', 'report.pdf', 200],
    ['text/plain', 'notes.txt', 5],
    ['text/markdown', 'README.md', 5],
    ['', 'server.log', 5],
    ['video/mp4', 'clip.mp4', 500],
    ['video/webm', 'clip.webm', 500],
    ['audio/mpeg', 'song.mp3', 100],
    ['audio/x-m4a', 'memo.m4a', 100],
    ['application/zip', 'bundle.zip', 500],
    ['application/x-zip-compressed', 'bundle.zip', 500],
    ['application/x-compressed-tar', 'backup.tar.gz', 500],
  ])('gives %j (%s) its class cap', (mime, name, megabytes) => {
    expect(capFor(mime, name)).toBe(megabytes * 1024 * 1024);
  });

  it.each(['', 'image/svg+xml', 'text/html'])('gives an unknown type (%j) the largest cap', (mime) => {
    expect(capFor(mime, 'file.bin')).toBe(MAX_FILE_BYTES);
    expect(capFor(mime)).toBe(MAX_FILE_BYTES);
  });
});

describe('accepted types', () => {
  it('caps files at 500 MB (video, archives) and never accepts SVG or HTML', () => {
    expect(MAX_FILE_BYTES).toBe(500 * 1024 * 1024);
    expect(FILE_ACCEPT).toBe(
      'image/jpeg,image/png,image/gif,image/webp,image/avif,application/pdf,text/plain,video/mp4,video/webm,' +
        'video/quicktime,video/x-matroska,video/x-msvideo,video/3gpp,' +
        'audio/mpeg,audio/mp4,audio/ogg,audio/wav,audio/flac,' +
        'application/zip,application/gzip,application/x-bzip2,application/x-xz,application/x-7z-compressed,' +
        'application/x-tar,' +
        'text/markdown,text/csv,application/json,audio/x-m4a,.txt,.md,.markdown,.csv,.tsv,.json,.log,' +
        '.mp3,.m4a,.ogg,.oga,.opus,.wav,.flac,' +
        '.mp4,.m4v,.webm,.mov,.mkv,.avi,.3gp,.3g2,' +
        '.zip,.gz,.tgz,.bz2,.tbz2,.xz,.txz,.7z,.tar,' +
        '.docx,.xlsx,.pptx,.odt,.ods,.odp,.epub,.kmz,.3mf,.sketch',
    );
  });
});

describe('videoFormatLabel', () => {
  it.each([
    ['video/mp4', 'MP4'],
    ['video/webm', 'WebM'],
    ['video/quicktime', 'MOV'],
    ['video/x-matroska', 'MKV'],
    ['video/x-msvideo', 'AVI'],
    ['video/3gpp', '3GP'],
    ['image/png', null],
  ])('names %s %s', (mime, label) => {
    expect(videoFormatLabel(mime)).toBe(label);
  });
});

describe('fileSchema', () => {
  const valid = { name: 'photo.png', size: 1234 };

  it('accepts a name and a size, and defaults the expiry', () => {
    expect(fileSchema.parse(valid)).toEqual({ ...valid, expiry: '1w' });
  });

  it('trims the name and drops unknown fields', () => {
    expect(fileSchema.parse({ ...valid, name: '  photo.png ', mimeType: 'image/png' })).toEqual({
      ...valid,
      expiry: '1w',
    });
  });

  it('accepts an optional password, trimmed like a paste’s', () => {
    expect(fileSchema.parse({ ...valid, password: '  secret123 ' })).toMatchObject({ password: 'secret123' });
    expect(fileSchema.safeParse({ ...valid, password: '   ' }).success).toBe(false);
    expect(fileSchema.safeParse({ ...valid, password: 'a'.repeat(129) }).success).toBe(false);
  });

  it('accepts an optional keepMetadata boolean (#96), and nothing else for it', () => {
    expect(fileSchema.parse(valid)).not.toHaveProperty('keepMetadata');
    expect(fileSchema.parse({ ...valid, keepMetadata: true })).toMatchObject({ keepMetadata: true });
    expect(fileSchema.parse({ ...valid, keepMetadata: false })).toMatchObject({ keepMetadata: false });
    expect(fileSchema.safeParse({ ...valid, keepMetadata: 'yes' }).success).toBe(false);
    expect(fileSchema.safeParse({ ...valid, keepMetadata: 1 }).success).toBe(false);
  });

  it.each([
    ['an empty name', { ...valid, name: '  ' }],
    ['a name over 255 characters', { ...valid, name: 'a'.repeat(256) }],
    ['an empty file', { ...valid, size: 0 }],
    ['a fractional size', { ...valid, size: 1.5 }],
    ['a size over 500 MB', { ...valid, size: MAX_FILE_BYTES + 1 }],
    ['a size as a string', { ...valid, size: '1234' }],
    ['a custom expiry without a date', { ...valid, expiry: 'custom' }],
  ])('rejects %s', (_, input) => {
    expect(fileSchema.safeParse(input).success).toBe(false);
  });
});
