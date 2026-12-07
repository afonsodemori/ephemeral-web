// Shared pieces of the metadata readers (#96). Pure module: no Nuxt auto-imports, no Node APIs,
// so it runs in the page (on a picked File) and in unit tests (on a Buffer).

/** Random access to a file's bytes: a `Blob` in the page, a `Uint8Array` in tests. */
export interface ByteSource {
  readonly size: number;
  /** Up to `length` bytes from `offset` (fewer at the end of the file). */
  read(offset: number, length: number): Promise<Uint8Array>;
}

/** What the Privacy check box shows. Every string is cleaned (cleanText()) and capped. */
export interface MediaMetadata {
  /** GPS position, signed decimal degrees; altitude in metres. */
  location?: { latitude: number; longitude: number; altitude?: number };
  /** A place name (Vorbis LOCATION, Apple's location name). */
  place?: string;
  /** When it was taken or recorded, as written in the file. */
  date?: string;
  camera?: string;
  lens?: string;
  serialNumber?: string;
  owner?: string;
  title?: string;
  artist?: string;
  album?: string;
  description?: string;
  comment?: string;
  copyright?: string;
  software?: string;
  coverArt?: boolean;
  /** Message keys for blocks with nothing above to show (`OTHER`: XMP, other tags…), each once. */
  other: OtherKey[];
}

export type TextField = Exclude<keyof MediaMetadata, 'location' | 'coverArt' | 'other'>;

/** What `other` lists, as message keys: the Privacy check translates them (`i18n/locales/`). */
export const OTHER = {
  xmp: 'metadata.other.xmp',
  iptc: 'metadata.other.iptc',
  textChunks: 'metadata.other.textChunks',
  cameraSettings: 'metadata.other.cameraSettings',
  gps: 'metadata.other.gps',
  timedMetadata: 'metadata.other.timedMetadata',
  tags: 'metadata.other.tags',
  metadata: 'metadata.other.metadata',
} as const;

export type OtherKey = (typeof OTHER)[keyof typeof OTHER];

/** Thrown inside a reader when the structure can't be walked; readMediaMetadata() catches it. */
export class UnreadableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnreadableError';
  }
}

export function emptyMetadata(): MediaMetadata {
  return { other: [] };
}

/** Longest string shown for one field. */
export const MAX_TEXT = 200;

/** Drops control characters (NULs included), collapses whitespace and caps the length. Empty → undefined. */
export function cleanText(text: string): string | undefined {
  // eslint-disable-next-line no-control-regex -- control characters are what it removes
  const controls = /[\u0000-\u001f\u007f-\u009f]+/g;
  const clean = text.replace(controls, ' ').replace(/\s+/g, ' ').trim();
  if (!clean) return undefined;
  return clean.length > MAX_TEXT ? `${clean.slice(0, MAX_TEXT - 1)}…` : clean;
}

/** Sets a text field unless it already has a value: the first one found wins. */
export function setText(metadata: MediaMetadata, field: TextField, text: string | undefined): void {
  if (metadata[field] !== undefined || text === undefined) return;
  const clean = cleanText(text);
  if (clean !== undefined) metadata[field] = clean;
}

export function addOther(metadata: MediaMetadata, key: OtherKey): void {
  if (!metadata.other.includes(key)) metadata.other.push(key);
}

export function setLocation(metadata: MediaMetadata, latitude: number, longitude: number, altitude?: number): void {
  if (metadata.location) return;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return;
  metadata.location = { latitude, longitude };
  if (altitude !== undefined && Number.isFinite(altitude)) metadata.location.altitude = altitude;
}

const utf8Decoder = new TextDecoder('utf-8');
const utf16leDecoder = new TextDecoder('utf-16le');
const utf16beDecoder = new TextDecoder('utf-16be');

/** ISO 8859-1, byte for code point (TextDecoder's `latin1` is Windows-1252). */
export function latin1(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return text;
}
export const utf8 = (bytes: Uint8Array) => utf8Decoder.decode(bytes);
export const utf16le = (bytes: Uint8Array) => utf16leDecoder.decode(bytes);
export const utf16be = (bytes: Uint8Array) => utf16beDecoder.decode(bytes);

/** UTF-16 with an optional BOM; big-endian without one. */
export function utf16(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return utf16le(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return utf16be(bytes.subarray(2));
  return utf16be(bytes);
}

export const ascii = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));

export function startsWith(bytes: Uint8Array, prefix: Uint8Array | string, at = 0): boolean {
  const p = typeof prefix === 'string' ? ascii(prefix) : prefix;
  if (at + p.length > bytes.length) return false;
  return p.every((byte, i) => bytes[at + i] === byte);
}

export const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** Four bytes as a type code (`moov`, `©nam`, `LIST`). */
export const fourCC = (bytes: Uint8Array, at = 0) => latin1(bytes.subarray(at, at + 4));

/** A source over bytes already in memory. */
export function bytesSource(bytes: Uint8Array): ByteSource {
  return {
    size: bytes.length,
    read: async (offset, length) => bytes.subarray(offset, Math.min(bytes.length, offset + length)),
  };
}

/** A source over a `Blob` (a picked `File`): each read is one slice, never the whole file. */
export function blobSource(blob: Blob): ByteSource {
  return {
    size: blob.size,
    read: async (offset, length) => new Uint8Array(await blob.slice(offset, offset + length).arrayBuffer()),
  };
}

/** Exactly `length` bytes from `offset`, or UnreadableError: for structures that must be whole. */
export async function readExactly(source: ByteSource, offset: number, length: number): Promise<Uint8Array> {
  if (offset < 0 || length < 0 || offset + length > source.size) throw new UnreadableError('truncated');
  const bytes = await source.read(offset, length);
  if (bytes.length !== length) throw new UnreadableError('truncated');
  return bytes;
}
