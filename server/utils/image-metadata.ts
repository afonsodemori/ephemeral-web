// Removes location and camera metadata from uploaded images, without re-encoding:
// whole metadata blocks are dropped and every other byte is copied as is.
// Spec: docs/specs/files.md (Metadata). Pure module: no Nitro imports.

/** Thrown when the stripper can't walk a file's structure. The upload answers 415. */
export class MalformedImageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MalformedImageError';
  }
}

/** The types stripImageMetadata() rewrites. Anything else (AVIF) is returned unchanged. */
export const STRIPPED_IMAGE_TYPES: ReadonlySet<string> = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

/**
 * Returns the image without its metadata blocks (Exif, XMP, IPTC, comments, text chunks).
 * Throws MalformedImageError if the structure can't be walked.
 */
export function stripImageMetadata(bytes: Uint8Array, mime: string): Uint8Array {
  switch (mime) {
    case 'image/jpeg':
      return stripJpeg(bytes);
    case 'image/png':
      return stripPng(bytes);
    case 'image/webp':
      return stripWebp(bytes);
    case 'image/gif':
      return stripGif(bytes);
    default:
      return bytes;
  }
}

const ascii = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));

function startsWith(bytes: Uint8Array, prefix: Uint8Array, at = 0): boolean {
  if (at + prefix.length > bytes.length) return false;
  return prefix.every((byte, i) => bytes[at + i] === byte);
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

// --- JPEG -------------------------------------------------------------------------

const EXIF_HEADER = ascii('Exif\0\0');
const ICC_HEADER = ascii('ICC_PROFILE\0');

const SOI = 0xd8;
const EOI = 0xd9;
const SOS = 0xda;
const COM = 0xfe;
const APP0 = 0xe0;
const APP1 = 0xe1;
const APP2 = 0xe2;
const APP14 = 0xee;
const APP15 = 0xef;

/** Markers without a length: TEM and RST0–RST7. */
const isStandalone = (marker: number) => marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7);

function keepJpegSegment(marker: number, payload: Uint8Array): boolean {
  if (marker === COM) return false;
  if (marker < APP0 || marker > APP15) return true; // DQT, DHT, SOFn, DRI…
  if (marker === APP0 || marker === APP14) return true; // JFIF; Adobe (CMYK needs it)
  if (marker === APP2) return startsWith(payload, ICC_HEADER);
  return false; // APP1 (Exif, XMP), APP3–APP13 (APP13: Photoshop/IPTC), APP15
}

/**
 * Walks the markers up to SOS (or an EOI with no scan, as in a tables-only stream),
 * drops the metadata segments, then copies the rest unchanged.
 */
function stripJpeg(bytes: Uint8Array): Uint8Array {
  if (bytes[0] !== 0xff || bytes[1] !== SOI) throw new MalformedImageError('JPEG: no SOI');

  const kept: Uint8Array[] = [];
  let leadingApp0: Uint8Array | null = null;
  let orientation: number | undefined;
  let pos = 2;

  for (;;) {
    if (bytes[pos] !== 0xff) throw new MalformedImageError('JPEG: expected a marker');
    while (bytes[pos] === 0xff) pos++; // fill bytes
    if (pos >= bytes.length) throw new MalformedImageError('JPEG: truncated');
    const marker = bytes[pos]!;
    const start = pos - 1;
    pos++;

    if (marker === SOS || marker === EOI) {
      kept.push(bytes.subarray(start));
      break;
    }
    if (marker === SOI || marker === 0x00) throw new MalformedImageError('JPEG: unexpected marker');
    if (isStandalone(marker)) {
      kept.push(bytes.subarray(start, pos));
      continue;
    }

    if (pos + 2 > bytes.length) throw new MalformedImageError('JPEG: truncated');
    const length = (bytes[pos]! << 8) | bytes[pos + 1]!;
    const end = pos + length;
    if (length < 2 || end > bytes.length) throw new MalformedImageError('JPEG: bad segment length');
    const payload = bytes.subarray(pos + 2, end);
    pos = end;

    if (marker === APP1 && orientation === undefined && startsWith(payload, EXIF_HEADER)) {
      orientation = readExifOrientation(payload.subarray(EXIF_HEADER.length));
    }
    if (!keepJpegSegment(marker, payload)) continue;

    const segment = bytes.subarray(start, end);
    if (marker === APP0 && kept.length === 0) leadingApp0 = segment;
    else kept.push(segment);
  }

  // JFIF wants APP0 right after SOI; the Exif segment goes right after it.
  const exif = orientation !== undefined && orientation !== 1 ? orientationExifSegment(orientation) : null;
  return concat([bytes.subarray(0, 2), ...(leadingApp0 ? [leadingApp0] : []), ...(exif ? [exif] : []), ...kept]);
}

const ORIENTATION_TAG = 0x0112;
const TIFF_SHORT = 3;

/**
 * The Orientation (1–8) from a TIFF structure (an Exif payload after `Exif\0\0`),
 * big- or little-endian. Undefined if it's missing or the structure is broken:
 * the segment is dropped anyway, so a broken one doesn't refuse the image.
 */
function readExifOrientation(tiff: Uint8Array): number | undefined {
  if (tiff.length < 8) return undefined;
  const order = String.fromCharCode(tiff[0]!, tiff[1]!);
  if (order !== 'II' && order !== 'MM') return undefined;
  const little = order === 'II';
  const data = view(tiff);
  if (data.getUint16(2, little) !== 42) return undefined;

  const ifd = data.getUint32(4, little);
  if (ifd + 2 > tiff.length) return undefined;
  const count = data.getUint16(ifd, little);

  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + i * 12;
    if (entry + 12 > tiff.length) return undefined;
    if (data.getUint16(entry, little) !== ORIENTATION_TAG) continue;
    if (data.getUint16(entry + 2, little) !== TIFF_SHORT || data.getUint32(entry + 4, little) !== 1) return undefined;
    const value = data.getUint16(entry + 8, little);
    return value >= 1 && value <= 8 ? value : undefined;
  }
  return undefined;
}

/** A minimal APP1 Exif segment: a big-endian TIFF header and one IFD holding only the Orientation. */
function orientationExifSegment(orientation: number): Uint8Array {
  const segment = new Uint8Array(36);
  const data = view(segment);
  segment.set([0xff, APP1], 0);
  data.setUint16(2, segment.length - 2); // segment length, its own two bytes included
  segment.set(EXIF_HEADER, 4);
  segment.set(ascii('MM'), 10); // TIFF header (offsets below are from here)
  data.setUint16(12, 42);
  data.setUint32(14, 8); // IFD0 right after the header
  data.setUint16(18, 1); // one entry
  data.setUint16(20, ORIENTATION_TAG);
  data.setUint16(22, TIFF_SHORT);
  data.setUint32(24, 1); // count
  data.setUint16(28, orientation); // value, left-justified in the 4-byte field
  data.setUint32(32, 0); // no next IFD
  return segment;
}

// --- PNG --------------------------------------------------------------------------

const PNG_SIGNATURE = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_DROPPED = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME']);

const isLetter = (byte: number) => (byte >= 0x41 && byte <= 0x5a) || (byte >= 0x61 && byte <= 0x7a);

/** Drops whole chunks. Each chunk has its own CRC, so the others stay valid. */
function stripPng(bytes: Uint8Array): Uint8Array {
  if (!startsWith(bytes, PNG_SIGNATURE)) throw new MalformedImageError('PNG: no signature');

  const data = view(bytes);
  const kept: Uint8Array[] = [bytes.subarray(0, PNG_SIGNATURE.length)];
  let pos = PNG_SIGNATURE.length;

  for (;;) {
    if (pos + 12 > bytes.length) throw new MalformedImageError('PNG: truncated');
    const length = data.getUint32(pos);
    const end = pos + 12 + length; // length, type, data, CRC
    const typeBytes = bytes.subarray(pos + 4, pos + 8);
    if (end > bytes.length || !typeBytes.every(isLetter)) throw new MalformedImageError('PNG: bad chunk');
    const type = String.fromCharCode(...typeBytes);

    if (!PNG_DROPPED.has(type)) kept.push(bytes.subarray(pos, end));
    pos = end;
    if (type === 'IEND') break;
  }

  kept.push(bytes.subarray(pos));
  return concat(kept);
}

// --- WebP -------------------------------------------------------------------------

const WEBP_DROPPED = new Set(['EXIF', 'XMP ']);
const VP8X_EXIF_FLAG = 0x08;
const VP8X_XMP_FLAG = 0x04;

/** Drops the EXIF and XMP chunks, clears their VP8X flags and rewrites the RIFF size. */
function stripWebp(bytes: Uint8Array): Uint8Array {
  if (!startsWith(bytes, ascii('RIFF')) || !startsWith(bytes, ascii('WEBP'), 8)) {
    throw new MalformedImageError('WebP: no RIFF header');
  }

  const data = view(bytes);
  const riffEnd = 8 + data.getUint32(4, true);
  if (riffEnd > bytes.length) throw new MalformedImageError('WebP: truncated');

  const kept: Uint8Array[] = [];
  let pos = 12;
  while (pos < riffEnd) {
    if (pos + 8 > riffEnd) throw new MalformedImageError('WebP: truncated chunk');
    const type = String.fromCharCode(...bytes.subarray(pos, pos + 4));
    const size = data.getUint32(pos + 4, true);
    const end = pos + 8 + size + (size % 2); // chunks are padded to an even size
    if (end > riffEnd) throw new MalformedImageError('WebP: bad chunk size');

    if (type === 'VP8X') {
      if (size < 10) throw new MalformedImageError('WebP: bad VP8X chunk');
      const chunk = bytes.slice(pos, end);
      chunk[8] = chunk[8]! & ~(VP8X_EXIF_FLAG | VP8X_XMP_FLAG);
      kept.push(chunk);
    } else if (!WEBP_DROPPED.has(type)) {
      kept.push(bytes.subarray(pos, end));
    }
    pos = end;
  }

  // Anything past the RIFF size isn't part of the image and is left out.
  const body = concat(kept);
  const header = new Uint8Array(12);
  header.set(bytes.subarray(0, 12));
  view(header).setUint32(4, 4 + body.length, true);
  return concat([header, body]);
}

// --- GIF --------------------------------------------------------------------------

const XMP_APPLICATION = ascii('XMP DataXMP');

/** Drops comment extensions and the XMP application extension. */
function stripGif(bytes: Uint8Array): Uint8Array {
  if (!startsWith(bytes, ascii('GIF87a')) && !startsWith(bytes, ascii('GIF89a'))) {
    throw new MalformedImageError('GIF: no header');
  }
  if (bytes.length < 13) throw new MalformedImageError('GIF: truncated');

  const colorTableSize = (packed: number) => (packed & 0x80 ? 3 * (1 << ((packed & 0x07) + 1)) : 0);
  const need = (end: number) => {
    if (end > bytes.length) throw new MalformedImageError('GIF: truncated');
    return end;
  };
  /** Skips data sub-blocks up to and including the zero-length terminator. */
  const skipSubBlocks = (from: number) => {
    let at = from;
    for (;;) {
      const size = bytes[need(at + 1) - 1]!;
      at = need(at + 1 + size);
      if (size === 0) return at;
    }
  };

  // Header and logical screen descriptor, then the global color table.
  let pos = need(13 + colorTableSize(bytes[10]!));
  const kept: Uint8Array[] = [bytes.subarray(0, pos)];

  // Encoders that leave out the trailer are common, so the file may end between blocks.
  while (pos < bytes.length) {
    const start = pos;
    const introducer = bytes[pos]!;

    if (introducer === 0x3b) {
      kept.push(bytes.subarray(start)); // trailer
      break;
    }

    if (introducer === 0x2c) {
      // Image descriptor, local color table, LZW minimum code size, image data.
      const descriptorEnd = need(pos + 10);
      pos = skipSubBlocks(need(descriptorEnd + colorTableSize(bytes[descriptorEnd - 1]!) + 1));
      kept.push(bytes.subarray(start, pos));
    } else if (introducer === 0x21) {
      const label = bytes[need(pos + 2) - 1]!;
      pos = skipSubBlocks(pos + 2);
      const isXmp = label === 0xff && bytes[start + 2] === 11 && startsWith(bytes, XMP_APPLICATION, start + 3);
      if (label !== 0xfe && !isXmp) kept.push(bytes.subarray(start, pos));
    } else {
      throw new MalformedImageError('GIF: unknown block');
    }
  }

  return concat(kept);
}
