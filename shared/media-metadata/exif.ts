import {
  addOther,
  latin1,
  OTHER,
  setLocation,
  setText,
  utf16le,
  utf16,
  view,
  type MediaMetadata,
  type TextField,
} from './common';

// Exif (#96): a TIFF structure, as found after `Exif\0\0` in a JPEG's APP1, a PNG's `eXIf` or a
// WebP's `EXIF` chunk. Reads IFD0, the Exif IFD and the GPS IFD, every offset bounds-checked.
// A broken structure never throws: whatever was read before it is kept.

const TYPE_SIZES: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8 };
const ASCII = 2;
const SHORT = 3;
const RATIONAL = 5;

const ORIENTATION = 0x0112;
const EXIF_IFD = 0x8769;
const GPS_IFD = 0x8825;
const INTEROP_IFD = 0xa005;

/** IFD0 tags shown, and the field each fills. */
const IFD0_TEXT: Record<number, TextField> = {
  0x010e: 'description', // ImageDescription
  0x0131: 'software',
  0x0132: 'date', // DateTime (modified): DateTimeOriginal, read first, wins
  0x013b: 'owner', // Artist
  0x8298: 'copyright',
};
/** Windows' XP tags: UCS-2 little-endian in BYTE arrays. */
const IFD0_XP: Record<number, TextField> = { 0x9c9b: 'title', 0x9c9c: 'comment', 0x9c9d: 'owner' };

const EXIF_TEXT: Record<number, TextField> = {
  0x9003: 'date', // DateTimeOriginal
  0xa430: 'owner', // CameraOwnerName
  0xa431: 'serialNumber', // BodySerialNumber
  0xa435: 'serialNumber', // LensSerialNumber
};
const LENS_MAKE = 0xa433;
const LENS_MODEL = 0xa434;
const USER_COMMENT = 0x9286;
/** Exif IFD tags that describe the file, not the shot: never "other camera settings". */
const EXIF_STRUCTURAL = new Set([0x9000, 0x9101, 0xa000, 0xa001, 0xa002, 0xa003, INTEROP_IFD]);

interface Entry {
  tag: number;
  type: number;
  count: number;
  /** The value's bytes (inline or at its offset), or null when they're out of bounds. */
  value: Uint8Array | null;
}

class Tiff {
  readonly little: boolean;
  private readonly data: DataView;

  constructor(readonly bytes: Uint8Array) {
    if (bytes.length < 8) throw new Error('short');
    const order = latin1(bytes.subarray(0, 2));
    if (order !== 'II' && order !== 'MM') throw new Error('byte order');
    this.little = order === 'II';
    this.data = view(bytes);
    if (this.u16(2) !== 42) throw new Error('magic');
  }

  u16 = (at: number) => this.data.getUint16(at, this.little);
  u32 = (at: number) => this.data.getUint32(at, this.little);

  /** The entries of the IFD at `offset`. Stops at the first entry out of bounds. */
  ifd(offset: number): Entry[] {
    if (offset < 8 || offset + 2 > this.bytes.length) return [];
    const count = this.u16(offset);
    const entries: Entry[] = [];
    for (let i = 0; i < count && i < 1000; i++) {
      const at = offset + 2 + i * 12;
      if (at + 12 > this.bytes.length) break;
      const type = this.u16(at + 2);
      const n = this.u32(at + 4);
      const size = (TYPE_SIZES[type] ?? 0) * n;
      let value: Uint8Array | null = null;
      if (size > 0 && size <= 4) value = this.bytes.subarray(at + 8, at + 8 + size);
      else if (size > 4) {
        const start = this.u32(at + 8);
        if (start + size <= this.bytes.length) value = this.bytes.subarray(start, start + size);
      }
      entries.push({ tag: this.u16(at), type, count: n, value });
    }
    return entries;
  }

  text(entry: Entry): string | undefined {
    if (entry.type !== ASCII || !entry.value) return undefined;
    return latin1(entry.value);
  }

  rational(entry: Entry, index = 0): number | undefined {
    if (entry.type !== RATIONAL || !entry.value || index >= entry.count) return undefined;
    const v = view(entry.value);
    const numerator = v.getUint32(index * 8, this.little);
    const denominator = v.getUint32(index * 8 + 4, this.little);
    return denominator === 0 ? undefined : numerator / denominator;
  }

  short(entry: Entry): number | undefined {
    if (entry.type !== SHORT || entry.count !== 1 || !entry.value) return undefined;
    return view(entry.value).getUint16(0, this.little);
  }

  long(entry: Entry): number | undefined {
    if (!entry.value || entry.count !== 1) return undefined;
    if (entry.type === 4) return view(entry.value).getUint32(0, this.little);
    return this.short(entry);
  }
}

/**
 * The Orientation (1–8) of a TIFF structure, or undefined if it's missing or the structure is
 * broken. Used by the image stripper (server/utils/image-metadata.ts), which writes it back.
 */
export function exifOrientation(tiffBytes: Uint8Array): number | undefined {
  let tiff: Tiff;
  try {
    tiff = new Tiff(tiffBytes);
  } catch {
    return undefined;
  }
  const entry = tiff.ifd(tiff.u32(4)).find((e) => e.tag === ORIENTATION);
  const value = entry && tiff.short(entry);
  return value !== undefined && value >= 1 && value <= 8 ? value : undefined;
}

/** Degrees, minutes and seconds (three rationals) as decimal degrees. */
function degrees(tiff: Tiff, entry: Entry | undefined): number | undefined {
  if (!entry) return undefined;
  const [d, m, s] = [0, 1, 2].map((i) => tiff.rational(entry, i));
  if (d === undefined) return undefined;
  return d + (m ?? 0) / 60 + (s ?? 0) / 3600;
}

/** Exif's UserComment: an 8-byte character code, then the text. */
function userComment(entry: Entry): string | undefined {
  if (!entry.value || entry.value.length <= 8) return undefined;
  const code = latin1(entry.value.subarray(0, 8)).replace(/\0+$/, '');
  const text = entry.value.subarray(8);
  if (code === 'UNICODE') return utf16(text);
  if (code === 'ASCII' || code === '') return latin1(text);
  return undefined; // JIS, or unknown
}

/** Reads a TIFF structure's fields into `metadata`. A broken structure keeps what was read. */
export function readExif(tiffBytes: Uint8Array, metadata: MediaMetadata): void {
  let tiff: Tiff;
  try {
    tiff = new Tiff(tiffBytes);
  } catch {
    return;
  }
  const ifd0 = tiff.ifd(tiff.u32(4));
  let make: string | undefined;
  let model: string | undefined;
  let exifOffset: number | undefined;
  let gpsOffset: number | undefined;
  const ifd0Text: [TextField, string | undefined][] = [];

  for (const entry of ifd0) {
    if (entry.tag === 0x010f) make = tiff.text(entry);
    else if (entry.tag === 0x0110) model = tiff.text(entry);
    else if (entry.tag === EXIF_IFD) exifOffset = tiff.long(entry);
    else if (entry.tag === GPS_IFD) gpsOffset = tiff.long(entry);
    else if (IFD0_TEXT[entry.tag]) ifd0Text.push([IFD0_TEXT[entry.tag]!, tiff.text(entry)]);
    else if (IFD0_XP[entry.tag] && entry.value) ifd0Text.push([IFD0_XP[entry.tag]!, utf16le(entry.value)]);
  }

  // The Exif IFD first: its DateTimeOriginal beats IFD0's DateTime.
  if (exifOffset !== undefined) {
    let lensMake: string | undefined;
    let lensModel: string | undefined;
    for (const entry of tiff.ifd(exifOffset)) {
      if (EXIF_TEXT[entry.tag]) setText(metadata, EXIF_TEXT[entry.tag]!, tiff.text(entry));
      else if (entry.tag === LENS_MAKE) lensMake = tiff.text(entry);
      else if (entry.tag === LENS_MODEL) lensModel = tiff.text(entry);
      else if (entry.tag === USER_COMMENT) setText(metadata, 'comment', userComment(entry));
      else if (!EXIF_STRUCTURAL.has(entry.tag)) addOther(metadata, OTHER.cameraSettings);
    }
    setText(metadata, 'lens', joinName(lensMake, lensModel));
  }
  for (const [field, text] of ifd0Text) setText(metadata, field, text);
  setText(metadata, 'camera', joinName(make, model));

  if (gpsOffset !== undefined) readGps(tiff, tiff.ifd(gpsOffset), metadata);
}

function readGps(tiff: Tiff, entries: Entry[], metadata: MediaMetadata): void {
  const byTag = new Map(entries.map((e) => [e.tag, e]));
  const latitude = degrees(tiff, byTag.get(0x0002));
  const longitude = degrees(tiff, byTag.get(0x0004));
  const ref = (tag: number) => tiff.text(byTag.get(tag) ?? { tag, type: 0, count: 0, value: null })?.trim()[0];

  if (latitude !== undefined && longitude !== undefined) {
    const altitudeEntry = byTag.get(0x0006);
    let altitude = altitudeEntry ? tiff.rational(altitudeEntry) : undefined;
    if (altitude !== undefined && byTag.get(0x0005)?.value?.[0] === 1) altitude = -altitude;
    setLocation(
      metadata,
      ref(0x0001) === 'S' ? -latitude : latitude,
      ref(0x0003) === 'W' ? -longitude : longitude,
      altitude,
    );
    return;
  }
  // A GPS IFD with more than its version but no position (a timestamp, a direction).
  if (entries.some((e) => e.tag !== 0x0000)) addOther(metadata, OTHER.gps);
}

/** "Apple" + "iPhone 15" → "Apple iPhone 15"; a model that already starts with the make stays as it is. */
export function joinName(make: string | undefined, model: string | undefined): string | undefined {
  const a = make?.replace(/\0/g, '').trim();
  const b = model?.replace(/\0/g, '').trim();
  if (a && b) return b.toLowerCase().startsWith(a.toLowerCase()) ? b : `${a} ${b}`;
  return a || b || undefined;
}
