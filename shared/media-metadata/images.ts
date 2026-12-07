import {
  addOther,
  fourCC,
  latin1,
  OTHER,
  setText,
  startsWith,
  UnreadableError,
  utf8,
  view,
  type MediaMetadata,
  type TextField,
} from './common';
import { readExif } from './exif';

// JPEG, PNG, WebP and GIF (#96): the blocks server/utils/image-metadata.ts drops, read into what
// the Privacy check shows. Images are at most 20 MB, so each reader gets the whole file.

const EXIF_HEADER = 'Exif\0\0';
const XMP_HEADER = 'http://ns.adobe.com/xap/1.0/\0';
const XMP_EXTENSION_HEADER = 'http://ns.adobe.com/xmp/extension/\0';
const ICC_HEADER = 'ICC_PROFILE\0';

/** Exif with or without its `Exif\0\0` header (WebP writers do both). */
function readExifPayload(payload: Uint8Array, metadata: MediaMetadata): void {
  readExif(startsWith(payload, EXIF_HEADER) ? payload.subarray(EXIF_HEADER.length) : payload, metadata);
}

// --- JPEG -------------------------------------------------------------------------

/** Walks the markers up to SOS, like the stripper. */
export function readJpeg(bytes: Uint8Array, metadata: MediaMetadata): void {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new UnreadableError('JPEG: no SOI');
  let pos = 2;

  for (;;) {
    if (bytes[pos] !== 0xff) throw new UnreadableError('JPEG: expected a marker');
    while (bytes[pos] === 0xff) pos++;
    if (pos >= bytes.length) throw new UnreadableError('JPEG: truncated');
    const marker = bytes[pos]!;
    pos++;
    if (marker === 0xda || marker === 0xd9) return; // SOS, EOI
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue; // no length
    if (pos + 2 > bytes.length) throw new UnreadableError('JPEG: truncated');
    const length = (bytes[pos]! << 8) | bytes[pos + 1]!;
    const end = pos + length;
    if (length < 2 || end > bytes.length) throw new UnreadableError('JPEG: bad segment length');
    readJpegSegment(marker, bytes.subarray(pos + 2, end), metadata);
    pos = end;
  }
}

function readJpegSegment(marker: number, payload: Uint8Array, metadata: MediaMetadata): void {
  if (marker === 0xfe) {
    setText(metadata, 'comment', decodeComment(payload));
    return;
  }
  if (marker < 0xe0 || marker > 0xef) return; // DQT, DHT, SOFn…: image data
  if (marker === 0xe0 || marker === 0xee) return; // JFIF, Adobe: kept by the stripper
  if (marker === 0xe2 && startsWith(payload, ICC_HEADER)) return; // kept too
  if (marker === 0xe1 && startsWith(payload, EXIF_HEADER)) readExifPayload(payload, metadata);
  else if (marker === 0xe1 && (startsWith(payload, XMP_HEADER) || startsWith(payload, XMP_EXTENSION_HEADER))) {
    addOther(metadata, OTHER.xmp);
  } else if (marker === 0xed) addOther(metadata, OTHER.iptc);
  else addOther(metadata, OTHER.metadata);
}

/** A comment: UTF-8 when it is valid UTF-8, else Latin-1. */
function decodeComment(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return latin1(bytes);
  }
}

// --- PNG --------------------------------------------------------------------------

const PNG_SIGNATURE = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** PNG text keywords shown, and the field each fills. Others count as "Text chunks". */
const PNG_KEYWORDS: Record<string, TextField> = {
  title: 'title',
  author: 'owner',
  description: 'description',
  copyright: 'copyright',
  software: 'software',
  'creation time': 'date',
  comment: 'comment',
  source: 'camera',
};

export function readPng(bytes: Uint8Array, metadata: MediaMetadata): void {
  if (!startsWith(bytes, PNG_SIGNATURE)) throw new UnreadableError('PNG: no signature');
  const data = view(bytes);
  let pos = PNG_SIGNATURE.length;
  let modified: string | undefined;

  for (;;) {
    if (pos + 12 > bytes.length) throw new UnreadableError('PNG: truncated');
    const length = data.getUint32(pos);
    const end = pos + 12 + length;
    if (end > bytes.length) throw new UnreadableError('PNG: bad chunk');
    const type = fourCC(bytes, pos + 4);
    const chunk = bytes.subarray(pos + 8, pos + 8 + length);

    if (type === 'eXIf') readExif(chunk, metadata);
    else if (type === 'tEXt') readPngText(chunk, false, metadata);
    else if (type === 'iTXt') readPngText(chunk, true, metadata);
    else if (type === 'zTXt') addOther(metadata, OTHER.textChunks);
    else if (type === 'tIME' && length === 7) modified = pngTime(chunk);
    pos = end;
    if (type === 'IEND') break;
  }
  setText(metadata, 'date', modified);
}

/** `tEXt` (Latin-1) or an uncompressed `iTXt` (UTF-8): keyword, NUL, text. */
function readPngText(chunk: Uint8Array, international: boolean, metadata: MediaMetadata): void {
  const nul = chunk.indexOf(0);
  if (nul < 1) return;
  const keyword = latin1(chunk.subarray(0, nul));
  if (keyword === 'XML:com.adobe.xmp') {
    addOther(metadata, OTHER.xmp);
    return;
  }

  let text: string | undefined;
  if (!international) text = latin1(chunk.subarray(nul + 1));
  else if (chunk[nul + 1] === 0) {
    // Compression flag 0, method, language tag NUL, translated keyword NUL, text.
    const language = chunk.indexOf(0, nul + 3);
    const translated = language < 0 ? -1 : chunk.indexOf(0, language + 1);
    if (translated >= 0) text = utf8(chunk.subarray(translated + 1));
  }

  const field = PNG_KEYWORDS[keyword.toLowerCase()];
  if (field && text !== undefined) setText(metadata, field, text);
  else addOther(metadata, OTHER.textChunks);
}

function pngTime(chunk: Uint8Array): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const year = (chunk[0]! << 8) | chunk[1]!;
  return `${year}-${pad(chunk[2]!)}-${pad(chunk[3]!)} ${pad(chunk[4]!)}:${pad(chunk[5]!)}:${pad(chunk[6]!)}`;
}

// --- WebP -------------------------------------------------------------------------

export function readWebp(bytes: Uint8Array, metadata: MediaMetadata): void {
  if (!startsWith(bytes, 'RIFF') || !startsWith(bytes, 'WEBP', 8)) throw new UnreadableError('WebP: no header');
  const data = view(bytes);
  const riffEnd = Math.min(bytes.length, 8 + data.getUint32(4, true));
  let pos = 12;

  while (pos + 8 <= riffEnd) {
    const type = fourCC(bytes, pos);
    const size = data.getUint32(pos + 4, true);
    const end = pos + 8 + size + (size % 2);
    if (pos + 8 + size > riffEnd) throw new UnreadableError('WebP: bad chunk size');
    const chunk = bytes.subarray(pos + 8, pos + 8 + size);
    if (type === 'EXIF') readExifPayload(chunk, metadata);
    else if (type === 'XMP ') addOther(metadata, OTHER.xmp);
    pos = end;
  }
}

// --- GIF --------------------------------------------------------------------------

const XMP_APPLICATION = 'XMP DataXMP';

export function readGif(bytes: Uint8Array, metadata: MediaMetadata): void {
  if (!startsWith(bytes, 'GIF87a') && !startsWith(bytes, 'GIF89a')) throw new UnreadableError('GIF: no header');
  if (bytes.length < 13) throw new UnreadableError('GIF: truncated');

  const colorTableSize = (packed: number) => (packed & 0x80 ? 3 * (1 << ((packed & 0x07) + 1)) : 0);
  const need = (end: number) => {
    if (end > bytes.length) throw new UnreadableError('GIF: truncated');
    return end;
  };
  /** Data sub-blocks from `from`: the position after the terminator, and their bytes joined. */
  const subBlocks = (from: number) => {
    const parts: Uint8Array[] = [];
    let at = from;
    for (;;) {
      const size = bytes[need(at + 1) - 1]!;
      const start = at + 1;
      at = need(start + size);
      if (size === 0) break;
      parts.push(bytes.subarray(start, at));
    }
    const joined = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let offset = 0;
    for (const part of parts) {
      joined.set(part, offset);
      offset += part.length;
    }
    return { end: at, data: joined };
  };

  let pos = need(13 + colorTableSize(bytes[10]!));
  while (pos < bytes.length) {
    const introducer = bytes[pos]!;
    if (introducer === 0x3b) return; // trailer
    if (introducer === 0x2c) {
      const descriptorEnd = need(pos + 10);
      pos = subBlocks(need(descriptorEnd + colorTableSize(bytes[descriptorEnd - 1]!) + 1)).end;
    } else if (introducer === 0x21) {
      const label = bytes[need(pos + 2) - 1]!;
      const start = pos;
      const { end, data } = subBlocks(pos + 2);
      if (label === 0xfe) setText(metadata, 'comment', decodeComment(data));
      else if (label === 0xff && bytes[start + 2] === 11 && startsWith(bytes, XMP_APPLICATION, start + 3)) {
        addOther(metadata, OTHER.xmp);
      }
      pos = end;
    } else {
      throw new UnreadableError('GIF: unknown block');
    }
  }
}
