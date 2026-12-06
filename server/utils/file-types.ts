// File type detection and file names. Spec: docs/specs/files.md (Type detection).
// Pure, kept free of Nitro auto-imports so unit tests can import it.

import { acceptedFileType, type AcceptedFileType } from '../../shared/utils/files';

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

const SIGNATURES: [mime: string, matches: (head: Uint8Array) => boolean][] = [
  ['image/jpeg', (h) => startsWith(h, [0xff, 0xd8, 0xff])],
  ['image/png', (h) => startsWith(h, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
  ['image/gif', (h) => startsWith(h, ascii('GIF87a')) || startsWith(h, ascii('GIF89a'))],
  ['image/webp', (h) => startsWith(h, ascii('RIFF')) && startsWith(h, ascii('WEBP'), 8)],
  ['image/avif', isAvif],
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
 */
export function downloadName(name: string, extension: string): string {
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  return `${stem}.${extension}`;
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
