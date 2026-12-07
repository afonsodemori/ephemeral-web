import {
  addOther,
  fourCC,
  latin1,
  OTHER,
  readExactly,
  setLocation,
  setText,
  startsWith,
  UnreadableError,
  utf16,
  utf8,
  view,
  type ByteSource,
  type MediaMetadata,
  type TextField,
} from './common';
import { joinName } from './exif';

// MP4, MOV, 3GP and M4A (#96): ISO base media boxes. Only the top-level box headers are read,
// one slice each, then the `moov` box whole (it holds every tag; the media is in `mdat`).

/** Most top-level boxes walked; real files have a handful. */
const MAX_TOP_BOXES = 256;
/** A larger `moov` (hours of video with tiny samples) isn't read: the page shows "none found". */
export const MAX_MOOV_BYTES = 16 * 1024 * 1024;
/** Boxes walked inside `moov`, and how deep. */
const MAX_BOXES = 20_000;
const MAX_DEPTH = 10;

/** The XMP `uuid` box (BE7ACFCB-97A9-42E8-9C71-999491E3AFAC). */
const XMP_UUID = Uint8Array.from([
  0xbe, 0x7a, 0xcf, 0xcb, 0x97, 0xa9, 0x42, 0xe8, 0x9c, 0x71, 0x99, 0x94, 0x91, 0xe3, 0xaf, 0xac,
]);

interface Box {
  type: string;
  /** The type as a number: an `ilst` item's type is an index into `keys`. */
  code: number;
  /** The payload, after the header. */
  data: Uint8Array;
}

/** The boxes in `bytes`, in order. A size past the end is an error; size 0 runs to the end. */
function children(bytes: Uint8Array, budget: { boxes: number }): Box[] {
  const boxes: Box[] = [];
  const data = view(bytes);
  let pos = 0;
  while (pos + 8 <= bytes.length) {
    if (--budget.boxes < 0) throw new UnreadableError('too many boxes');
    let size = data.getUint32(pos);
    let header = 8;
    if (size === 1) {
      if (pos + 16 > bytes.length) throw new UnreadableError('truncated box');
      size = Number(data.getBigUint64(pos + 8));
      header = 16;
    } else if (size === 0) size = bytes.length - pos;
    if (size < header || pos + size > bytes.length) throw new UnreadableError('bad box size');
    boxes.push({
      type: fourCC(bytes, pos + 4),
      code: data.getUint32(pos + 4),
      data: bytes.subarray(pos + header, pos + size),
    });
    pos += size;
  }
  return boxes;
}

export async function readIsoBmff(source: ByteSource, metadata: MediaMetadata): Promise<void> {
  let offset = 0;
  for (let i = 0; i < MAX_TOP_BOXES && offset + 8 <= source.size; i++) {
    const header = await readExactly(source, offset, Math.min(24, source.size - offset));
    const data = view(header);
    let size = data.getUint32(0);
    let headerSize = 8;
    if (size === 1) {
      if (header.length < 16) throw new UnreadableError('truncated box');
      size = Number(data.getBigUint64(8));
      headerSize = 16;
    } else if (size === 0) size = source.size - offset;
    if (size < headerSize || offset + size > source.size) throw new UnreadableError('bad box size');
    const type = fourCC(header, 4);

    if (type === 'moov') {
      if (size > MAX_MOOV_BYTES) throw new UnreadableError('moov too large');
      const moov = await readExactly(source, offset + headerSize, size - headerSize);
      readContainer(moov, metadata, { boxes: MAX_BOXES }, 0);
    } else if (type === 'uuid' && startsWith(header, XMP_UUID, headerSize)) {
      addOther(metadata, OTHER.xmp);
    } else if (type === 'udta' || type === 'meta') {
      if (size > MAX_MOOV_BYTES) throw new UnreadableError('box too large');
      const box = await readExactly(source, offset + headerSize, size - headerSize);
      readBox({ type, code: 0, data: box }, metadata, { boxes: MAX_BOXES }, 0);
    }
    offset += size;
  }
}

/** `moov`, `trak`, `mdia`: walks the boxes that can hold tags. */
function readContainer(bytes: Uint8Array, metadata: MediaMetadata, budget: { boxes: number }, depth: number): void {
  if (depth > MAX_DEPTH) throw new UnreadableError('too deep');
  for (const box of children(bytes, budget)) readBox(box, metadata, budget, depth + 1);
}

function readBox(box: Box, metadata: MediaMetadata, budget: { boxes: number }, depth: number): void {
  switch (box.type) {
    case 'trak':
    case 'mdia':
      readContainer(box.data, metadata, budget, depth);
      return;
    case 'hdlr':
      // Version/flags, pre_defined, then the handler type. A `meta` track holds timed metadata
      // (an iPhone's location and motion samples).
      if (fourCC(box.data, 8) === 'meta') addOther(metadata, OTHER.timedMetadata);
      return;
    case 'udta':
      readUserData(box.data, metadata, budget, depth);
      return;
    case 'meta':
      readMeta(box.data, metadata, budget, depth);
      return;
    case 'uuid':
      if (startsWith(box.data, XMP_UUID)) addOther(metadata, OTHER.xmp);
      return;
  }
}

// --- udta: QuickTime `©xxx` atoms, 3GPP boxes ------------------------------------

/** Four-character codes shown, and the field each fills. `©` is 0xA9. */
const ATOM_FIELDS: Record<string, TextField> = {
  '©nam': 'title',
  '©ART': 'artist',
  aART: 'artist',
  '©alb': 'album',
  '©day': 'date',
  '©cmt': 'comment',
  desc: 'description',
  ldes: 'description',
  '©des': 'description',
  cprt: 'copyright',
  '©cpy': 'copyright',
  '©too': 'software',
  '©swr': 'software',
  '©enc': 'software',
  '©aut': 'owner',
  '©wrt': 'owner',
  // 3GPP (TS 26.244): full box, language, string.
  titl: 'title',
  auth: 'owner',
  perf: 'artist',
  dscp: 'description',
  albm: 'album',
  yrrc: 'date',
};
const MAKE = '©mak';
const MODEL = '©mod';
const LOCATION = '©xyz';
const THREE_GPP = new Set(['titl', 'auth', 'perf', 'dscp', 'albm', 'cprt', 'yrrc', 'loci']);

function readUserData(bytes: Uint8Array, metadata: MediaMetadata, budget: { boxes: number }, depth: number): void {
  let make: string | undefined;
  let model: string | undefined;
  for (const box of children(bytes, budget)) {
    if (box.type === 'meta') readMeta(box.data, metadata, budget, depth + 1);
    else if (box.type === 'loci') readLoci(box.data, metadata);
    else if (box.type === 'yrrc' && box.data.length >= 6)
      setText(metadata, 'date', String(view(box.data).getUint16(4)));
    else if (THREE_GPP.has(box.type)) setText(metadata, ATOM_FIELDS[box.type]!, threeGppString(box.data));
    else if (box.type === LOCATION) setIso6709(metadata, atomText(box.data));
    else if (box.type === MAKE) make = atomText(box.data);
    else if (box.type === MODEL) model = atomText(box.data);
    else if (ATOM_FIELDS[box.type]) setText(metadata, ATOM_FIELDS[box.type]!, atomText(box.data));
    else if (box.type.startsWith('©')) addOther(metadata, OTHER.tags);
    else if (box.type === 'XMP_') addOther(metadata, OTHER.xmp);
  }
  setText(metadata, 'camera', joinName(make, model));
}

/**
 * A `©xxx` atom's text: QuickTime's form (a 16-bit length, a 16-bit language, the text),
 * or iTunes' form (a `data` box) as some writers put it in `udta` too.
 */
function atomText(bytes: Uint8Array): string | undefined {
  if (bytes.length >= 16 && fourCC(bytes, 4) === 'data') return dataValue(bytes.subarray(8));
  if (bytes.length < 4) return undefined;
  const length = view(bytes).getUint16(0);
  return utf8(bytes.subarray(4, 4 + length));
}

/** A 3GPP string box: version and flags, a packed language, then a NUL-terminated UTF-8 or UTF-16 string. */
function threeGppString(bytes: Uint8Array): string | undefined {
  if (bytes.length < 7) return undefined;
  const text = bytes.subarray(6);
  return text[0] === 0xfe && text[1] === 0xff ? utf16(text) : utf8(text);
}

/** 3GPP's location box: language, name, role, then longitude, latitude and altitude in 16.16 fixed point. */
function readLoci(bytes: Uint8Array, metadata: MediaMetadata): void {
  if (bytes.length < 6) return;
  let pos = 6;
  const utf16Name = bytes[pos] === 0xfe && bytes[pos + 1] === 0xff;
  let end = pos;
  if (utf16Name) {
    while (end + 1 < bytes.length && (bytes[end] !== 0 || bytes[end + 1] !== 0)) end += 2;
  } else {
    while (end < bytes.length && bytes[end] !== 0) end++;
  }
  setText(metadata, 'place', utf16Name ? utf16(bytes.subarray(pos, end)) : utf8(bytes.subarray(pos, end)));
  pos = end + (utf16Name ? 2 : 1) + 1; // terminator, role
  if (pos + 12 > bytes.length) return;
  const data = view(bytes);
  const fixed = (at: number) => data.getInt32(at) / 65536;
  setLocation(metadata, fixed(pos + 4), fixed(pos), fixed(pos + 8));
}

/**
 * ISO 6709 (`+48.8566+002.3522+035.000/`): latitude ±DD, ±DDMM or ±DDMMSS and longitude ±DDD,
 * ±DDDMM or ±DDDMMSS, each with optional decimals, then an optional altitude.
 */
export function parseIso6709(text: string): { latitude: number; longitude: number; altitude?: number } | null {
  const match = /^\s*([+-])(\d+)(\.\d+)?([+-])(\d+)(\.\d+)?(?:([+-]\d+(?:\.\d+)?))?/.exec(text);
  if (!match) return null;
  const angle = (sign: string, whole: string, fraction: string | undefined, degreeDigits: number) => {
    const extra = whole.length - degreeDigits;
    if (extra !== 0 && extra !== 2 && extra !== 4) return NaN;
    const d = Number(whole.slice(0, degreeDigits));
    const rest = whole.slice(degreeDigits) + (fraction ?? '');
    let value: number;
    if (extra === 0) value = Number(whole + (fraction ?? ''));
    else if (extra === 2) value = d + Number(rest) / 60;
    else value = d + Number(rest.slice(0, 2)) / 60 + Number(rest.slice(2)) / 3600;
    return sign === '-' ? -value : value;
  };
  const latitude = angle(match[1]!, match[2]!, match[3], 2);
  const longitude = angle(match[4]!, match[5]!, match[6], 3);
  if (Number.isNaN(latitude) || Number.isNaN(longitude)) return null;
  const altitude = match[7] !== undefined ? Number(match[7]) : undefined;
  return altitude === undefined ? { latitude, longitude } : { latitude, longitude, altitude };
}

function setIso6709(metadata: MediaMetadata, text: string | undefined): void {
  const position = text ? parseIso6709(text) : null;
  if (position) setLocation(metadata, position.latitude, position.longitude, position.altitude);
  else if (text) addOther(metadata, OTHER.gps);
}

// --- meta: iTunes `ilst`, Apple `mdta` keys ---------------------------------------

/** Apple's `mdta` keys (`com.apple.quicktime.…`) shown, and the field each fills. */
const APPLE_KEYS: Record<string, TextField> = {
  'com.apple.quicktime.software': 'software',
  'com.apple.quicktime.creationdate': 'date',
  'com.apple.quicktime.author': 'owner',
  'com.apple.quicktime.artist': 'artist',
  'com.apple.quicktime.album': 'album',
  'com.apple.quicktime.title': 'title',
  'com.apple.quicktime.comment': 'comment',
  'com.apple.quicktime.description': 'description',
  'com.apple.quicktime.copyright': 'copyright',
  'com.apple.quicktime.location.name': 'place',
};
const APPLE_LOCATION = 'com.apple.quicktime.location.ISO6709';
const APPLE_MAKE = 'com.apple.quicktime.make';
const APPLE_MODEL = 'com.apple.quicktime.model';

/**
 * A `meta` box. ISO's is a full box (4 bytes of version and flags before its children);
 * QuickTime's isn't: its first child (`hdlr`) starts right away.
 */
function readMeta(bytes: Uint8Array, metadata: MediaMetadata, budget: { boxes: number }, depth: number): void {
  if (depth > MAX_DEPTH) throw new UnreadableError('too deep');
  const body = fourCC(bytes, 4) === 'hdlr' ? bytes : bytes.subarray(4);
  const boxes = children(body, budget);
  const keys = readKeys(boxes.find((b) => b.type === 'keys')?.data);
  const ilst = boxes.find((b) => b.type === 'ilst');
  if (boxes.some((b) => b.type === 'xml ' || b.type === 'XMP_')) addOther(metadata, OTHER.xmp);
  if (!ilst) return;

  let make: string | undefined;
  let model: string | undefined;
  for (const item of children(ilst.data, budget)) {
    // With `keys`, an item's type is a 1-based index into them.
    const key = keys.length > 0 ? keys[item.code - 1] : undefined;
    const name = key ?? item.type;
    const data = children(item.data, budget).find((b) => b.type === 'data');
    if (!data) continue;
    if (name === 'covr') {
      metadata.coverArt = true;
      continue;
    }
    const value = dataValue(data.data);
    if (name === APPLE_LOCATION || name === LOCATION) setIso6709(metadata, value);
    else if (name === APPLE_MAKE || name === MAKE) make = value;
    else if (name === APPLE_MODEL || name === MODEL) model = value;
    else if (APPLE_KEYS[name]) setText(metadata, APPLE_KEYS[name]!, value);
    else if (ATOM_FIELDS[name]) setText(metadata, ATOM_FIELDS[name]!, value);
    else addOther(metadata, OTHER.tags);
  }
  setText(metadata, 'camera', joinName(make, model));
}

/** `keys`: version and flags, a count, then (size, namespace, name) entries. */
function readKeys(bytes: Uint8Array | undefined): string[] {
  if (!bytes || bytes.length < 8) return [];
  const data = view(bytes);
  const count = data.getUint32(4);
  const keys: string[] = [];
  let pos = 8;
  for (let i = 0; i < count && pos + 8 <= bytes.length; i++) {
    const size = data.getUint32(pos);
    if (size < 8 || pos + size > bytes.length) break;
    keys.push(latin1(bytes.subarray(pos + 8, pos + size)));
    pos += size;
  }
  return keys;
}

/** A `data` box's payload: a type indicator, a locale, the value. Text types only. */
function dataValue(bytes: Uint8Array): string | undefined {
  if (bytes.length < 8) return undefined;
  const type = view(bytes).getUint32(0) & 0xffffff;
  const value = bytes.subarray(8);
  if (type === 1) return utf8(value);
  if (type === 2) return utf16(value);
  if (type === 0) return utf8(value); // "implicit": text in practice for these keys
  return undefined; // numbers, pictures
}
