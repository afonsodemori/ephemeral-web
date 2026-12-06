import { describe, expect, it } from 'vitest';
import {
  contentDisposition,
  detectFileType,
  detectTextFile,
  downloadName,
  ebmlDocType,
  isUnsupportedVideo,
  sanitizeFileName,
  servedType,
} from '../../server/utils/file-types';
import { EXECUTABLE_ZIP_EXTENSIONS, isExecutableZipName, type AcceptedFileType } from '../../shared/utils/files';
import {
  MP3_FRAME,
  avif,
  bzip2,
  bzip2Block,
  ebml,
  flac,
  ftyp,
  gif,
  gzip,
  jpeg,
  m4a,
  mov,
  mp3,
  mp4,
  ogg,
  pdf,
  png,
  sevenZip,
  tar,
  wav,
  webp,
  xz,
  zip,
} from '../helpers/files';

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
    ['RIFF with neither WEBP nor WAVE', bytes('RIFF\x24\x00\x00\x00RMIDdata')],
    ['a truncated WebP', webp().subarray(0, 10)],
    ['an AVIF brand past the end of the ftyp box', Buffer.concat([avif('mif1', []), bytes('avif')])],
    ['a truncated ftyp box', avif().subarray(0, 10)],
  ])('rejects %s', (_, head) => {
    expect(detectFileType(head)).toBeNull();
  });
});

describe('detectFileType: video', () => {
  const MP4 = { class: 'video', mime: 'video/mp4', extension: 'mp4' };
  const WEBM = { class: 'video', mime: 'video/webm', extension: 'webm' };

  it.each(['isom', 'iso2', 'iso4', 'iso5', 'iso6', 'mp41', 'mp42', 'avc1', 'dash', 'M4V '])(
    'detects an MP4 with the major brand %j',
    (brand) => {
      expect(detectFileType(mp4(brand))).toEqual(MP4);
    },
  );

  it('detects an MP4 followed by other boxes', () => {
    expect(detectFileType(mp4('mp42', 8192))).toEqual(MP4);
  });

  it('keeps an ftyp with an AVIF brand an image', () => {
    expect(detectFileType(avif())).toMatchObject({ class: 'image', mime: 'image/avif' });
    expect(detectFileType(ftyp('isom', ['isom', 'avif']))).toMatchObject({ mime: 'image/avif' });
  });

  it.each([
    ['a MOV (qt)', mov()],
    ['a 3GP', ftyp('3gp4', ['3gp4', 'isom'])],
    ['a HEIC photo', ftyp('heic', ['mif1', 'heic'])],
    ['an MP4 brand only among the compatible ones', ftyp('XAVC', ['XAVC', 'mp42', 'iso2'])],
    ['an ftyp box shorter than 16 bytes', Buffer.concat([Buffer.from([0, 0, 0, 12]), Buffer.from('ftypisom\0\0\0\0')])],
    ['a truncated ftyp', mp4().subarray(0, 10)],
  ])('refuses %s', (_, head) => {
    expect(detectFileType(head)).toBeNull();
  });

  it.each([
    ['a 1-byte header size', ebml('webm')],
    ['an 8-byte header size', ebml('webm', { sizeLength: 8 })],
  ])('detects a WebM with %s', (_, head) => {
    expect(detectFileType(head)).toEqual(WEBM);
  });

  it.each([
    ['Matroska', ebml('matroska')],
    ['Matroska, 8-byte header size', ebml('matroska', { sizeLength: 8 })],
    ['an EBML header cut before its DocType', ebml('webm').subarray(0, 12)],
    ['an EBML magic alone', Buffer.from([0x1a, 0x45, 0xdf, 0xa3])],
  ])('refuses %s', (_, head) => {
    expect(detectFileType(head)).toBeNull();
  });
});

describe('detectFileType: audio', () => {
  const audio = (mime: string, extension: string) => ({ class: 'audio' as const, mime, extension });
  const MP3 = audio('audio/mpeg', 'mp3');

  it.each([
    ['an ID3v2.4 tag', mp3()],
    ['an ID3v2.3 tag', Buffer.from([...Buffer.from('ID3'), 3, 0, 0, 0x00, 0x00, 0x02, 0x01])],
    ['a bare frame header', mp3({ id3: false })],
    ['an MPEG-2 frame header (24 kHz, FF F3)', Buffer.from([0xff, 0xf3, 0x84, 0xc4])],
    ['an MPEG-2.5 frame header (8 kHz, FF E3)', Buffer.from([0xff, 0xe3, 0x18, 0xc4])],
    ['a free-format frame (bitrate index 0000)', Buffer.from([0xff, 0xfb, 0x00, 0x64])],
  ])('detects an MP3 by %s', (_, head) => {
    expect(detectFileType(head)).toEqual(MP3);
  });

  it.each([
    ['bitrate index 1111', [0xff, 0xfb, 0xf0, 0x64]],
    ['sample-rate index 11', [0xff, 0xfb, 0x9c, 0x64]],
    ['layer II', [0xff, 0xfd, 0x90, 0x64]],
    ['AAC in ADTS (layer 00)', [0xff, 0xf1, 0x50, 0x80]],
    ['the reserved MPEG version 01', [0xff, 0xeb, 0x90, 0x64]],
    ['a truncated frame header', MP3_FRAME.slice(0, 3)],
  ])('refuses a frame header with %s', (_, head) => {
    expect(detectFileType(Buffer.from(head))).toBeNull();
  });

  it.each([
    ['text that starts with "ID3 "', bytes('ID3 tags explained\n')],
    ['an ID3 version 5', Buffer.from([...Buffer.from('ID3'), 5, 0, 0, 0, 0, 0, 0])],
    ['an ID3 revision FF', Buffer.from([...Buffer.from('ID3'), 4, 0xff, 0, 0, 0, 0, 0])],
    ['an ID3 size byte above 7F', Buffer.from([...Buffer.from('ID3'), 4, 0, 0, 0, 0, 0x80, 0])],
    ['a truncated ID3 header', bytes('ID3\x04\x00')],
  ])('refuses %s', (_, head) => {
    expect(detectFileType(head)).toBeNull();
  });

  it('detects ftyp M4A as audio/mp4, not video', () => {
    expect(detectFileType(m4a())).toEqual(audio('audio/mp4', 'm4a'));
  });

  it.each([
    ['Opus', ogg('opus')],
    ['Vorbis', ogg('vorbis')],
  ])('detects Ogg %s', (_, head) => {
    expect(detectFileType(head)).toEqual(audio('audio/ogg', 'ogg'));
  });

  it('finds the first packet after a longer segment table', () => {
    const page = ogg('opus');
    // Two lacing values (255, then the rest): the packet moves one byte further.
    const twoSegments = Buffer.concat([page.subarray(0, 26), Buffer.from([2, 255]), page.subarray(27)]);
    expect(detectFileType(twoSegments)).toEqual(audio('audio/ogg', 'ogg'));
  });

  it.each([
    ['Ogg Theora (video)', ogg('theora')],
    ['Ogg FLAC', Buffer.concat([ogg('opus').subarray(0, 28), Buffer.from('\x7fFLAC\x01\x00', 'latin1')])],
    ['an Ogg page of another version', Buffer.concat([Buffer.from('OggS\x01'), ogg('opus').subarray(5)])],
    ['an Ogg page cut before its packet', ogg('vorbis').subarray(0, 30)],
    ['OggS alone', bytes('OggS')],
  ])('refuses %s', (_, head) => {
    expect(detectFileType(head)).toBeNull();
  });

  it('detects RIFF…WAVE as audio/wav, keeps RIFF…WEBP an image and refuses RIFF…AVI', () => {
    expect(detectFileType(wav())).toEqual(audio('audio/wav', 'wav'));
    expect(detectFileType(webp())).toMatchObject({ class: 'image', mime: 'image/webp' });
    expect(detectFileType(bytes('RIFF\x24\x00\x00\x00AVI LIST'))).toBeNull();
  });

  it('detects fLaC as audio/flac', () => {
    expect(detectFileType(flac())).toEqual(audio('audio/flac', 'flac'));
  });

  it('serves audio under its own type and extension', () => {
    expect(servedType(audio('audio/ogg', 'ogg'), 'voice.opus')).toEqual({ contentType: 'audio/ogg', extension: 'ogg' });
  });
});

describe('detectFileType: archives', () => {
  const archive = (mime: string, extension: string) => ({ class: 'archive', mime, extension });

  it.each([
    ['a zip', zip(), 'application/zip', 'zip'],
    ['an empty zip', zip(null), 'application/zip', 'zip'],
    ['a gzip', gzip(), 'application/gzip', 'gz'],
    ['an empty bzip2 stream', bzip2(), 'application/x-bzip2', 'bz2'],
    ['a bzip2 stream with data', bzip2Block(), 'application/x-bzip2', 'bz2'],
    ['an xz', xz(), 'application/x-xz', 'xz'],
    ['a 7z', sevenZip(), 'application/x-7z-compressed', '7z'],
    ['a POSIX tar', tar(), 'application/x-tar', 'tar'],
    ['a GNU tar', tar({ gnu: true }), 'application/x-tar', 'tar'],
  ])('detects %s', (_, head, mime, extension) => {
    expect(detectFileType(head)).toEqual(archive(mime, extension));
  });

  it('finds a tar by ustar at offset 257, even when its first name looks like another signature', () => {
    expect(detectFileType(tar({ name: 'GIF89a.txt' }))).toEqual(archive('application/x-tar', 'tar'));
    expect(detectFileType(tar({ name: '%PDF-notes.txt' }))).toEqual(archive('application/x-tar', 'tar'));
  });

  it('needs the whole tar magic: a 200-byte buffer is not a tar, nor is a header cut inside the magic', () => {
    expect(detectFileType(tar().subarray(0, 200))).toBeNull();
    expect(detectFileType(tar().subarray(0, 261))).toBeNull();
    expect(detectFileType(tar().subarray(0, 263))).toEqual(archive('application/x-tar', 'tar'));
  });

  it.each([
    ['a text file starting with BZh', bytes('BZh, the start of a sentence, not a stream.\n')],
    ['BZh with a block size out of range', Buffer.from([0x42, 0x5a, 0x68, 0x30, 0x31, 0x41, 0x59, 0x26, 0x53, 0x59])],
    ['gzip with a method other than deflate', Buffer.from([0x1f, 0x8b, 0x07, 0x00])],
    ['a spanned zip marker', Buffer.from([0x50, 0x4b, 0x07, 0x08, 0x00, 0x00])],
    ['ustar at the wrong offset', Buffer.concat([Buffer.alloc(256), bytes('ustar\x0000'), Buffer.alloc(300)])],
  ])('refuses %s', (_, head) => {
    expect(detectFileType(head)).toBeNull();
  });
});

describe('archive download names', () => {
  const ARCHIVES: Record<string, AcceptedFileType> = {
    zip: { class: 'archive', mime: 'application/zip', extension: 'zip' },
    gzip: { class: 'archive', mime: 'application/gzip', extension: 'gz' },
    bzip2: { class: 'archive', mime: 'application/x-bzip2', extension: 'bz2' },
    xz: { class: 'archive', mime: 'application/x-xz', extension: 'xz' },
    '7z': { class: 'archive', mime: 'application/x-7z-compressed', extension: '7z' },
    tar: { class: 'archive', mime: 'application/x-tar', extension: 'tar' },
  };
  const served = (format: string, name: string) => {
    const { contentType, extension } = servedType(ARCHIVES[format]!, name);
    return { contentType, name: downloadName(name, extension) };
  };

  it.each([
    ['gzip', 'backup.tar.gz', 'backup.tar.gz'],
    ['gzip', 'logs.tgz', 'logs.tgz'],
    ['gzip', 'data.gz', 'data.gz'],
    ['gzip', 'LOGS.TGZ', 'LOGS.tgz'],
    ['gzip', 'x.bin', 'x.gz'],
    ['gzip', 'dump', 'dump.gz'],
    ['bzip2', 'src.tar.bz2', 'src.tar.bz2'],
    ['bzip2', 'src.tbz2', 'src.tbz2'],
    ['bzip2', 'src.gz', 'src.bz2'],
    ['xz', 'src.tar.xz', 'src.tar.xz'],
    ['xz', 'src.txz', 'src.txz'],
    ['xz', 'src.tgz', 'src.xz'],
    ['7z', 'site.7z.zip', 'site.7z'],
    ['7z', 'site.7z', 'site.7z'],
    ['tar', 'backup.tgz', 'backup.tar'],
    ['tar', 'backup', 'backup.tar'],
  ])('%s named %s downloads as %s', (format, name, expected) => {
    expect(served(format, name)).toEqual({ contentType: ARCHIVES[format]!.mime, name: expected });
  });

  it.each([
    ['report.docx', 'report.docx'],
    ['map.kmz', 'map.kmz'],
    ['archive.zip', 'archive.zip'],
    ['REPORT.DOCX', 'REPORT.docx'],
    ['page.html.zip', 'page.html.zip'],
    ['bundle', 'bundle.zip'],
    ['bundle.', 'bundle.zip'],
    ['.env', '.env.zip'],
  ])('a zip named %s keeps its own extension, or gets .zip: %s', (name, expected) => {
    expect(served('zip', name)).toEqual({ contentType: 'application/zip', name: expected });
  });
});

describe('isExecutableZipName', () => {
  it.each(EXECUTABLE_ZIP_EXTENSIONS)('refuses a zip named .%s, in any case', (extension) => {
    expect(isExecutableZipName(`file.${extension}`)).toBe(true);
    expect(isExecutableZipName(`file.${extension.toUpperCase()}`)).toBe(true);
  });

  it.each(['app.apk', 'lib.JAR', 'archive.zip.html', 'Setup.Exe'])('refuses %s', (name) => {
    expect(isExecutableZipName(name)).toBe(true);
  });

  it.each(['report.docx', 'map.kmz', 'archive.zip', 'page.html.zip', 'bundle', 'apk', '.apk', 'app.apk.'])(
    'accepts %s (only the last extension counts)',
    (name) => {
      expect(isExecutableZipName(name)).toBe(false);
    },
  );
});

describe('ebmlDocType', () => {
  it('reads the DocType', () => {
    expect(ebmlDocType(ebml('webm'))).toBe('webm');
    expect(ebmlDocType(ebml('matroska', { sizeLength: 8 }))).toBe('matroska');
  });

  it('drops trailing NULs', () => {
    expect(ebmlDocType(ebml('webm\0\0'))).toBe('webm');
  });

  it.each([
    ['no EBML magic', png()],
    ['a size byte of 0 (longer than 8 bytes)', Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x00, 0x42, 0x82])],
    ['an element running past the header', Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x84, 0x42, 0x82, 0x84, 0x77])],
    ['no DocType in the header', Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x84, 0x42, 0x86, 0x81, 0x01])],
  ])('is null with %s', (_, head) => {
    expect(ebmlDocType(head)).toBeNull();
  });
});

describe('isUnsupportedVideo', () => {
  it.each([
    ['a MOV (qt)', mov()],
    ['a 3GP', ftyp('3gp5', ['3gp5', 'isom'])],
    ['a 3G2', ftyp('3g2a', ['3g2a'])],
    ['a Matroska', ebml('matroska')],
    ['an AVI', Buffer.from('RIFF\x24\x00\x00\x00AVI LIST', 'latin1')],
  ])('is true for %s', (_, head) => {
    expect(isUnsupportedVideo(head)).toBe(true);
  });

  it.each([
    ['an MP4', mp4()],
    ['a WebM', ebml('webm')],
    ['an M4A', ftyp('M4A ', ['M4A '])],
    ['an AVIF', avif()],
    ['a WebP', webp()],
    ['a PNG', png()],
    ['empty input', new Uint8Array()],
  ])('is false for %s', (_, head) => {
    expect(isUnsupportedVideo(head)).toBe(false);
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
    ['never doubles the extension', 'photo.png.txt', 'png', 'photo.png'],
    ['never doubles it in another case', 'site.7Z.zip', '7z', 'site.7Z'],
    ['keeps a name that is only the extension', '.7z.zip', '7z', '.7z.7z'],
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
