// File type detection and file names. Spec: docs/specs/files.md (Type detection).
// Pure, kept free of Nitro auto-imports so unit tests can import it.

import { acceptedFileType, lastExtension, textExtension, type AcceptedFileType } from '../../shared/utils/files';

/** Bytes to read from the start of a file for detection. */
export const DETECT_BYTES = 4096;

const ascii = (text: string) => Array.from(text, (c) => c.charCodeAt(0));

function startsWith(head: Uint8Array, bytes: number[], offset = 0): boolean {
  if (head.length < offset + bytes.length) return false;
  return bytes.every((byte, i) => head[offset + i] === byte);
}

function readUint32(head: Uint8Array, offset: number): number {
  return ((head[offset]! << 24) | (head[offset + 1]! << 16) | (head[offset + 2]! << 8) | head[offset + 3]!) >>> 0;
}

const AVIF_BRANDS = [ascii('avif'), ascii('avis')];

/**
 * AVIF: an `ftyp` box at offset 4 whose major brand (offset 8) or one of its
 * compatible brands (from offset 16, 4 bytes each, to the end of the box) is
 * `avif` or `avis`. Only the bytes in `head` are read.
 */
function isAvif(head: Uint8Array): boolean {
  if (!startsWith(head, ascii('ftyp'), 4)) return false;

  const boxSize = readUint32(head, 0);
  if (boxSize < 16) return false;
  if (AVIF_BRANDS.some((brand) => startsWith(head, brand, 8))) return true;

  const end = Math.min(boxSize, head.length);
  for (let offset = 16; offset + 4 <= end; offset += 4) {
    if (AVIF_BRANDS.some((brand) => startsWith(head, brand, offset))) return true;
  }
  return false;
}

/**
 * The major brand of an ISO base media file (`ftyp` box at offset 4, brand at offset 8),
 * or null. The box holds at least the major brand and the minor version (16 bytes).
 */
function ftypMajorBrand(head: Uint8Array): string | null {
  if (!startsWith(head, ascii('ftyp'), 4) || head.length < 12 || readUint32(head, 0) < 16) return null;
  return String.fromCharCode(...head.subarray(8, 12));
}

/**
 * MP4 major brands browsers play as `video/mp4`. Not here: `qt  ` (MOV) and `3g*` (3GP),
 * refused as videos browsers don't all play (#77 converts them), `M4A ` (audio, matched
 * as `audio/mp4`), and image brands (AVIF is matched before, HEIC never).
 */
const MP4_BRANDS = new Set(['isom', 'iso2', 'iso4', 'iso5', 'iso6', 'mp41', 'mp42', 'avc1', 'dash', 'M4V ']);

const isMp4 = (head: Uint8Array) => MP4_BRANDS.has(ftypMajorBrand(head) ?? '');

const EBML_MAGIC = [0x1a, 0x45, 0xdf, 0xa3];
const EBML_DOCTYPE_ID = 0x4282;

/**
 * An EBML variable-length integer at `offset`: 1 to 8 bytes, its length given by the
 * first byte's leading zeros. `keepMarker` keeps the length bit (element IDs are written
 * with it); sizes drop it, and a size of all ones means "unknown". Null when it doesn't fit.
 */
function readVint(
  head: Uint8Array,
  offset: number,
  keepMarker: boolean,
): { value: number; length: number; unknown: boolean } | null {
  const first = head[offset];
  if (first === undefined || first === 0) return null;
  const length = Math.clz32(first) - 23; // clz32 counts 24 leading zeros above a byte
  if (offset + length > head.length) return null;

  const marker = 0x80 >> (length - 1);
  let value = keepMarker ? first : first & (marker - 1);
  let allOnes = (first & (marker - 1)) === marker - 1;
  for (let i = 1; i < length; i++) {
    const byte = head[offset + i]!;
    // Multiplication, not shifts: 8-byte sizes don't fit in 32 bits.
    value = value * 256 + byte;
    allOnes &&= byte === 0xff;
  }
  return { value, length, unknown: !keepMarker && allOnes };
}

/**
 * The DocType of an EBML file (`webm`, `matroska`): the `0x4282` element inside the
 * EBML header at offset 0, trailing NULs dropped. Null when there's no EBML header or
 * the DocType isn't within `head`.
 */
export function ebmlDocType(head: Uint8Array): string | null {
  if (!startsWith(head, EBML_MAGIC)) return null;
  const headerSize = readVint(head, 4, false);
  if (!headerSize) return null;

  let offset = 4 + headerSize.length;
  const end = headerSize.unknown ? head.length : Math.min(offset + headerSize.value, head.length);
  while (offset < end) {
    const id = readVint(head, offset, true);
    const size = id && readVint(head, offset + id.length, false);
    if (!id || !size || size.unknown) return null;

    const dataStart = offset + id.length + size.length;
    const dataEnd = dataStart + size.value;
    if (dataEnd > end) return null;
    if (id.value === EBML_DOCTYPE_ID) {
      return String.fromCharCode(...head.subarray(dataStart, dataEnd)).replace(/\0+$/, '');
    }
    offset = dataEnd;
  }
  return null;
}

/**
 * An ID3v2 tag at offset 0, which MP3 files start with: `ID3`, a major version of 2 to 4,
 * a revision other than `FF`, a flags byte, then a 4-byte "syncsafe" size whose bytes
 * are all below `80`. The checks past `ID3` keep a text file that begins with "ID3 tags…"
 * out of the audio class.
 */
function isId3v2(head: Uint8Array): boolean {
  if (!startsWith(head, ascii('ID3')) || head.length < 10) return false;
  const major = head[3]!;
  return major >= 2 && major <= 4 && head[4] !== 0xff && head.subarray(6, 10).every((byte) => byte < 0x80);
}

/**
 * An MPEG audio frame header at offset 0 (an MP3 without an ID3 tag): the 11-bit sync
 * (`FF Ex` or `FF Fx`), a version other than the reserved `01`, layer III (`01`),
 * a bitrate index other than `1111` and a sample-rate index other than `11`.
 */
function isMp3Frame(head: Uint8Array): boolean {
  if (head.length < 4 || head[0] !== 0xff || (head[1]! & 0xe0) !== 0xe0) return false;
  const version = (head[1]! >> 3) & 0b11;
  const layer = (head[1]! >> 1) & 0b11;
  const bitrate = head[2]! >> 4;
  const sampleRate = (head[2]! >> 2) & 0b11;
  return version !== 0b01 && layer === 0b01 && bitrate !== 0b1111 && sampleRate !== 0b11;
}

/**
 * Ogg audio: the first page (`OggS`, version 0) holds one packet per lacing value
 * (page segment count at offset 26, the table after it), and its first packet is a
 * Vorbis (`01 vorbis`) or Opus (`OpusHead`) identification header. Anything else
 * in an Ogg (Theora video, FLAC, Speex) is refused.
 */
function isOggAudio(head: Uint8Array): boolean {
  if (!startsWith(head, ascii('OggS')) || head.length < 27 || head[4] !== 0) return false;
  const packet = 27 + head[26]!;
  return startsWith(head, [0x01, ...ascii('vorbis')], packet) || startsWith(head, ascii('OpusHead'), packet);
}

/**
 * bzip2: `BZh`, a block size from `1` to `9`, then the first block's magic (the digits of pi)
 * or, for an empty stream, the end-of-stream magic (the digits of sqrt(pi)). `BZh` alone is
 * printable, so a text file starting with it stays text.
 */
function isBzip2(head: Uint8Array): boolean {
  if (!startsWith(head, ascii('BZh')) || head.length < 10 || head[3]! < 0x31 || head[3]! > 0x39) return false;
  return (
    startsWith(head, [0x31, 0x41, 0x59, 0x26, 0x53, 0x59], 4) ||
    startsWith(head, [0x17, 0x72, 0x45, 0x38, 0x50, 0x90], 4)
  );
}

/** Where a tar header has its magic: POSIX `ustar\0` or GNU `ustar  \0`. Read at least 263 bytes. */
const TAR_MAGIC_OFFSET = 257;

const isTar = (head: Uint8Array) =>
  startsWith(head, ascii('ustar\0'), TAR_MAGIC_OFFSET) || startsWith(head, ascii('ustar  \0'), TAR_MAGIC_OFFSET);

const SIGNATURES: [mime: string, matches: (head: Uint8Array) => boolean][] = [
  // First: a tar starts with its first entry's name, which may itself look like a signature (`GIF89a.txt`).
  ['application/x-tar', isTar],
  ['image/jpeg', (h) => startsWith(h, [0xff, 0xd8, 0xff])],
  ['image/png', (h) => startsWith(h, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
  ['image/gif', (h) => startsWith(h, ascii('GIF87a')) || startsWith(h, ascii('GIF89a'))],
  ['image/webp', (h) => startsWith(h, ascii('RIFF')) && startsWith(h, ascii('WEBP'), 8)],
  // Before MP4: an `ftyp` with an AVIF brand is an image.
  ['image/avif', isAvif],
  ['application/pdf', (h) => startsWith(h, ascii('%PDF-'))],
  ['video/mp4', isMp4],
  ['video/webm', (h) => ebmlDocType(h) === 'webm'],
  ['audio/mpeg', (h) => isId3v2(h) || isMp3Frame(h)],
  ['audio/mp4', (h) => ftypMajorBrand(h) === 'M4A '],
  ['audio/ogg', isOggAudio],
  ['audio/wav', (h) => startsWith(h, ascii('RIFF')) && startsWith(h, ascii('WAVE'), 8)],
  ['audio/flac', (h) => startsWith(h, ascii('fLaC'))],
  // A local file header, or the end of central directory record that an empty zip is.
  ['application/zip', (h) => startsWith(h, [0x50, 0x4b, 0x03, 0x04]) || startsWith(h, [0x50, 0x4b, 0x05, 0x06])],
  // ID, then the compression method: deflate (`08`) is the only one gzip defines.
  ['application/gzip', (h) => startsWith(h, [0x1f, 0x8b, 0x08])],
  ['application/x-bzip2', isBzip2],
  ['application/x-xz', (h) => startsWith(h, [0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00])],
  ['application/x-7z-compressed', (h) => startsWith(h, [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c])],
];

/**
 * The type of a file from its leading bytes (at least `DETECT_BYTES` of them,
 * or the whole file if shorter), or null if it isn't an accepted format.
 * Never trust the client's MIME type or the file's extension.
 */
export function detectFileType(head: Uint8Array): AcceptedFileType | null {
  for (const [mime, matches] of SIGNATURES) {
    if (matches(head)) return acceptedFileType(mime) ?? null;
  }
  return null;
}

/**
 * Whether a file `detectFileType()` refused is a video browsers don't all play: MOV
 * (`ftyp qt  `), 3GP (`ftyp 3g…`), Matroska (EBML DocType `matroska`) or AVI
 * (`RIFF…AVI `). It gets its own 415 message; #77 converts them.
 */
export function isUnsupportedVideo(head: Uint8Array): boolean {
  const brand = ftypMajorBrand(head);
  return (
    brand === 'qt  ' ||
    brand?.startsWith('3g') === true ||
    ebmlDocType(head) === 'matroska' ||
    (startsWith(head, ascii('RIFF')) && startsWith(head, ascii('AVI '), 8))
  );
}

/**
 * Text has no magic bytes: `bytes` (the whole file) is text only if `name` has an
 * extension on the text list, it holds no NUL byte, and it decodes as UTF-8 (a BOM is
 * allowed). Returns the text type with the file's own extension, or null.
 * Call it only for a file that `detectFileType()` didn't recognize.
 */
export function detectTextFile(bytes: Uint8Array, name: string): AcceptedFileType | null {
  const extension = textExtension(name);
  if (!extension || bytes.includes(0)) return null;

  try {
    // fatal: invalid UTF-8 throws instead of becoming U+FFFD. A leading BOM is skipped.
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
  return { ...acceptedFileType('text/plain')!, extension };
}

/**
 * Compressed tars keep their short form (`.tgz`): an archive with one of these extensions
 * keeps it, and `.tar.gz` stays as it is since only its last extension is replaced.
 */
const KEPT_ARCHIVE_EXTENSIONS: Record<string, readonly string[]> = {
  'application/gzip': ['gz', 'tgz'],
  'application/x-bzip2': ['bz2', 'tbz2'],
  'application/x-xz': ['xz', 'txz'],
};

/**
 * The `Content-Type` and download extension for a stored file. Text is always served as
 * UTF-8 plain text, under its own extension from the list (`notes.md` stays `.md`).
 * A zip keeps its own extension (`report.docx`), or gets `.zip` without one: a zip named with
 * an extension on `EXECUTABLE_ZIP_EXTENSIONS` was refused at upload. gzip, bzip2 and xz keep
 * a compound tar extension (`.tgz`, `.tar.gz`); anything else gets the canonical one.
 */
export function servedType(type: AcceptedFileType, fileName: string): { contentType: string; extension: string } {
  if (type.class === 'text') {
    return { contentType: 'text/plain; charset=utf-8', extension: textExtension(fileName) ?? type.extension };
  }

  const own = lastExtension(fileName);
  const keepsOwn =
    own !== undefined &&
    (type.mime === 'application/zip' || KEPT_ARCHIVE_EXTENSIONS[type.mime]?.includes(own) === true);
  return { contentType: type.mime, extension: keepsOwn ? own : type.extension };
}

export const FILE_NAME_MAX_BYTES = 255;
const FALLBACK_NAME = 'file';
const encoder = new TextEncoder();

/**
 * The name stored in `file_name`: the base name only (after the last `/` or `\`),
 * control characters removed, whitespace trimmed, at most 255 bytes of UTF-8
 * (cut between characters). An empty result becomes `file`.
 */
export function sanitizeFileName(name: string): string {
  const base = name.slice(Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1);
  const clean = base.replace(/\p{Cc}/gu, '').trim();

  let result = '';
  let bytes = 0;
  for (const char of clean) {
    const size = encoder.encode(char).length;
    if (bytes + size > FILE_NAME_MAX_BYTES) break;
    result += char;
    bytes += size;
  }

  return result.trim() || FALLBACK_NAME;
}

/**
 * The download name: the stored name with its last extension replaced by the
 * canonical one of the detected type. A leading dot isn't an extension (`.env` keeps it).
 * When what's left already ends in that extension, it isn't doubled (`site.7z.zip` → `site.7z`).
 */
export function downloadName(name: string, extension: string): string {
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ending = `.${extension}`;
  const stemDot = stem.length - ending.length;
  if (stemDot > 0 && stem.slice(stemDot).toLowerCase() === ending) return stem;
  return `${stem}${ending}`;
}

/** ASCII-only stand-in for `filename=`: accents dropped, anything else unsafe becomes `_`. */
function asciiFallback(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\x20-\x7e]|["\\]/gu, '_');
}

/** RFC 5987 `ext-value` encoding: percent-encodes everything outside `attr-char`. */
function encodeRfc5987(value: string): string {
  return encodeURIComponent(value).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`,
  );
}

/** A `Content-Disposition` value with an ASCII fallback and the UTF-8 name (RFC 6266, RFC 5987). */
export function contentDisposition(name: string, disposition: 'inline' | 'attachment'): string {
  return `${disposition}; filename="${asciiFallback(name)}"; filename*=UTF-8''${encodeRfc5987(name)}`;
}
