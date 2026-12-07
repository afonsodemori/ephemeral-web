import { jpegSegment, JPEG_APP0, JPEG_SCAN, JPEG_SOF0, pngChunk } from './files';

// Files carrying metadata for the Privacy check's readers (#96), built byte by byte.

// --- TIFF / Exif ------------------------------------------------------------------

export interface TiffEntry {
  tag: number;
  ascii?: string;
  short?: number;
  /** Rationals as [numerator, denominator] pairs. */
  rationals?: [number, number][];
  /** Raw bytes, stored as `type` (BYTE by default, UNDEFINED with 7). */
  bytes?: Buffer;
  type?: number;
}

/**
 * A TIFF structure: IFD0, then the Exif and GPS IFDs (their pointers added to IFD0), then
 * every value too large to sit in its entry.
 */
export function tiff(
  { ifd0, exif, gps }: { ifd0: TiffEntry[]; exif?: TiffEntry[]; gps?: TiffEntry[] },
  littleEndian = false,
): Buffer {
  const u16 = (v: number) => {
    const b = Buffer.alloc(2);
    if (littleEndian) b.writeUInt16LE(v);
    else b.writeUInt16BE(v);
    return b;
  };
  const u32 = (v: number) => {
    const b = Buffer.alloc(4);
    if (littleEndian) b.writeUInt32LE(v);
    else b.writeUInt32BE(v);
    return b;
  };

  const first = [...ifd0];
  if (exif) first.push({ tag: 0x8769 });
  if (gps) first.push({ tag: 0x8825 });
  const ifds = [first, ...(exif ? [exif] : []), ...(gps ? [gps] : [])];
  const ifdSize = (entries: TiffEntry[]) => 2 + 12 * entries.length + 4;
  const ifdOffsets: number[] = [];
  let offset = 8;
  for (const entries of ifds) {
    ifdOffsets.push(offset);
    offset += ifdSize(entries);
  }
  const exifOffset = exif ? ifdOffsets[1]! : 0;
  const gpsOffset = gps ? ifdOffsets.at(-1)! : 0;

  const data: Buffer[] = [];
  let dataOffset = offset;
  const encoded = ifds.map((entries) => {
    const parts: Buffer[] = [u16(entries.length)];
    for (const entry of entries) {
      let type: number;
      let value: Buffer;
      let count: number;
      if (entry.tag === 0x8769 && !entry.ascii) [type, value, count] = [4, u32(exifOffset), 1];
      else if (entry.tag === 0x8825 && !entry.ascii && entry.short === undefined)
        [type, value, count] = [4, u32(gpsOffset), 1];
      else if (entry.ascii !== undefined) {
        value = Buffer.from(`${entry.ascii}\0`, 'latin1');
        [type, count] = [2, value.length];
      } else if (entry.short !== undefined) [type, value, count] = [3, u16(entry.short), 1];
      else if (entry.rationals) {
        value = Buffer.concat(entry.rationals.flatMap(([n, d]) => [u32(n), u32(d)]));
        [type, count] = [5, entry.rationals.length];
      } else {
        value = entry.bytes ?? Buffer.alloc(0);
        [type, count] = [entry.type ?? 1, value.length];
      }
      let field: Buffer;
      if (value.length <= 4) field = Buffer.concat([value, Buffer.alloc(4 - value.length)]);
      else {
        field = u32(dataOffset);
        data.push(value);
        dataOffset += value.length;
      }
      parts.push(u16(entry.tag), u16(type), u32(count), field);
    }
    parts.push(u32(0));
    return Buffer.concat(parts);
  });

  return Buffer.concat([Buffer.from(littleEndian ? 'II' : 'MM', 'ascii'), u16(42), u32(8), ...encoded, ...data]);
}

/** Degrees, minutes and seconds as three rationals. */
const dms = (d: number, m: number, s100: number): [number, number][] => [
  [d, 1],
  [m, 1],
  [s100, 100],
];

/** A phone photo's Exif: camera, dates, lens, settings and a position (41.38878° N, 2.17° E, 35 m). */
export function photoTiff({ littleEndian = false, south = false, west = false } = {}): Buffer {
  return tiff(
    {
      ifd0: [
        { tag: 0x010f, ascii: 'Apple' },
        { tag: 0x0110, ascii: 'iPhone 15 Pro' },
        { tag: 0x0112, short: 6 },
        { tag: 0x0131, ascii: '17.1.2' },
        { tag: 0x0132, ascii: '2026:11:30 10:00:00' },
      ],
      exif: [
        { tag: 0x829a, rationals: [[1, 120]] }, // ExposureTime
        { tag: 0x9003, ascii: '2026:11:29 18:42:07' },
        { tag: 0xa002, short: 4032 }, // PixelXDimension: structural
        { tag: 0xa433, ascii: 'Apple' },
        { tag: 0xa434, ascii: 'iPhone 15 Pro back camera 6.86mm f/1.78' },
      ],
      gps: [
        { tag: 0x0001, ascii: south ? 'S' : 'N' },
        { tag: 0x0002, rationals: dms(41, 23, 1960) },
        { tag: 0x0003, ascii: west ? 'W' : 'E' },
        { tag: 0x0004, rationals: dms(2, 10, 1200) },
        { tag: 0x0005, bytes: Buffer.from([0]) },
        { tag: 0x0006, rationals: [[35, 1]] },
      ],
    },
    littleEndian,
  );
}

export const exifSegment = (tiffBytes: Buffer) =>
  jpegSegment(0xe1, Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiffBytes]));

/** A JPEG: SOI, APP0, the given segments, SOF0, then a scan to EOI. */
export function jpegWith(...segments: Buffer[]): Buffer {
  return Buffer.concat([Buffer.from([0xff, 0xd8]), JPEG_APP0, ...segments, JPEG_SOF0, JPEG_SCAN]);
}

// --- PNG, WebP, GIF -----------------------------------------------------------------

export function pngWith(...chunks: Buffer[]): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(1, 0);
  header.writeUInt32BE(1, 4);
  header.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    ...chunks,
    pngChunk('IDAT', Buffer.from([0x78, 0x9c, 0x63, 0x00, 0x00, 0x00, 0x01, 0x00, 0x01])),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function riffChunk(id: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.write(id, 0, 'latin1');
  head.writeUInt32LE(data.length, 4);
  return Buffer.concat([head, data, data.length % 2 ? Buffer.alloc(1) : Buffer.alloc(0)]);
}

function riff(form: string, chunks: Buffer[]): Buffer {
  const body = Buffer.concat([Buffer.from(form, 'latin1'), ...chunks]);
  const head = Buffer.alloc(8);
  head.write('RIFF', 0, 'latin1');
  head.writeUInt32LE(body.length, 4);
  return Buffer.concat([head, body]);
}

/** An extended WebP: VP8X, a tiny VP8L image, then EXIF and XMP chunks. */
export function webpWith({ exif, xmp }: { exif?: Buffer; xmp?: string }): Buffer {
  const vp8x = Buffer.alloc(10);
  vp8x[0] = (exif ? 0x08 : 0) | (xmp ? 0x04 : 0);
  const image = Buffer.from('LwAAABAHEBERiIj+BwA=', 'base64');
  return riff('WEBP', [
    riffChunk('VP8X', vp8x),
    riffChunk('VP8L', image),
    ...(exif ? [riffChunk('EXIF', exif)] : []),
    ...(xmp ? [riffChunk('XMP ', Buffer.from(xmp, 'utf8'))] : []),
  ]);
}

/** A 1×1 GIF89a with a comment extension and an XMP application extension before its image. */
export function gifWith({ comment, xmp }: { comment?: string; xmp?: boolean }): Buffer {
  const base = Buffer.from('R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==', 'base64');
  const headerEnd = 13 + 6; // header, screen descriptor, 2-color table
  const blocks: Buffer[] = [];
  if (comment) {
    const text = Buffer.from(comment, 'latin1');
    blocks.push(Buffer.from([0x21, 0xfe, text.length]), text, Buffer.from([0]));
  }
  if (xmp) {
    const body = Buffer.from('<x:xmpmeta/>', 'latin1');
    blocks.push(Buffer.from([0x21, 0xff, 11]), Buffer.from('XMP DataXMP', 'latin1'));
    blocks.push(Buffer.from([body.length]), body, Buffer.from([0]));
  }
  return Buffer.concat([base.subarray(0, headerEnd), ...blocks, base.subarray(headerEnd)]);
}

// --- ISO base media (MP4, MOV, M4A) -------------------------------------------------

export function box(type: string, ...payload: Buffer[]): Buffer {
  const body = Buffer.concat(payload);
  const head = Buffer.alloc(8);
  head.writeUInt32BE(8 + body.length, 0);
  head.write(type, 4, 'latin1');
  return Buffer.concat([head, body]);
}

/** A box whose type is a number (an `ilst` item pointing at a `keys` entry). */
export function indexBox(index: number, ...payload: Buffer[]): Buffer {
  const b = box('xxxx', ...payload);
  b.writeUInt32BE(index, 4);
  return b;
}

export const fullBox = (type: string, ...payload: Buffer[]) => box(type, Buffer.alloc(4), ...payload);

/** A `data` box holding UTF-8 text (well-known type 1). */
export function dataBox(text: string): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(1, 0);
  return box('data', head, Buffer.from(text, 'utf8'));
}

/** A QuickTime `udta` text atom: length, language, text. */
export function quickTimeText(type: string, text: string): Buffer {
  const value = Buffer.from(text, 'utf8');
  const head = Buffer.alloc(4);
  head.writeUInt16BE(value.length, 0);
  head.writeUInt16BE(0x15c7, 2);
  return box(type, head, value);
}

/** A `hdlr` box with handler type `handler`. */
export function hdlr(handler: string): Buffer {
  const body = Buffer.alloc(20);
  body.write(handler, 4, 'latin1');
  return fullBox('hdlr', body, Buffer.from('\0'));
}

/** Apple's `meta` (QuickTime form, no version): `mdta` handler, `keys`, `ilst`. */
export function appleMeta(entries: [string, string][]): Buffer {
  const keys = entries.map(([key]) => {
    const name = Buffer.from(key, 'latin1');
    const head = Buffer.alloc(8);
    head.writeUInt32BE(8 + name.length, 0);
    head.write('mdta', 4, 'latin1');
    return Buffer.concat([head, name]);
  });
  const count = Buffer.alloc(4);
  count.writeUInt32BE(entries.length);
  return box(
    'meta',
    hdlr('mdta'),
    fullBox('keys', count, ...keys),
    box('ilst', ...entries.map(([, value], i) => indexBox(i + 1, dataBox(value)))),
  );
}

export const C = '©';

/** An iPhone-style MOV: `ftyp`, a large `mdat`, then `moov` with Apple keys, a `©xyz` and a metadata track. */
export function movWithMetadata(mdatBytes = 1000): Buffer {
  const moov = box(
    'moov',
    fullBox('mvhd', Buffer.alloc(96)),
    box('trak', box('mdia', hdlr('vide'))),
    box('trak', box('mdia', hdlr('meta'))),
    box('udta', quickTimeText(`${C}xyz`, '+41.3888+002.1700+035.000/')),
    appleMeta([
      ['com.apple.quicktime.make', 'Apple'],
      ['com.apple.quicktime.model', 'iPhone 15 Pro'],
      ['com.apple.quicktime.software', '17.1.2'],
      ['com.apple.quicktime.creationdate', '2026-11-29T18:42:07+0100'],
      ['com.apple.quicktime.location.ISO6709', '+41.3888+002.1700+035.000/'],
      ['com.apple.quicktime.content.identifier', 'A1B2C3'],
    ]),
  );
  const ftyp = box('ftyp', Buffer.from('qt  \0\0\0\0qt  ', 'latin1'));
  return Buffer.concat([ftyp, box('mdat', Buffer.alloc(mdatBytes)), moov]);
}

// --- MP3, FLAC, Ogg, WAV ------------------------------------------------------------

const synchsafe = (n: number) => Buffer.from([(n >> 21) & 0x7f, (n >> 14) & 0x7f, (n >> 7) & 0x7f, n & 0x7f]);

/** An ID3v2.3 or v2.4 frame. */
export function id3Frame(id: string, body: Buffer, version: 3 | 4 = 3): Buffer {
  const head = Buffer.alloc(10);
  head.write(id, 0, 'latin1');
  if (version === 3) head.writeUInt32BE(body.length, 4);
  else synchsafe(body.length).copy(head, 4);
  return Buffer.concat([head, body]);
}

/** A text frame: encoding byte, then the text (Latin-1 for 0, UTF-16 with BOM for 1, UTF-8 for 3). */
export function id3Text(id: string, text: string, encoding: 0 | 1 | 3 = 0, version: 3 | 4 = 3): Buffer {
  const value =
    encoding === 1
      ? Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')])
      : Buffer.from(text, encoding === 3 ? 'utf8' : 'latin1');
  return id3Frame(id, Buffer.concat([Buffer.from([encoding]), value]), version);
}

export function id3Tag(frames: Buffer[], version: 3 | 4 = 3, padding = 16): Buffer {
  const body = Buffer.concat([...frames, Buffer.alloc(padding)]);
  return Buffer.concat([Buffer.from([0x49, 0x44, 0x33, version, 0, 0]), synchsafe(body.length), body]);
}

/** ID3v1: `TAG`, title, artist, album, year, comment, genre. */
export function id3v1({ title = '', artist = '', album = '', year = '', comment = '' }): Buffer {
  const tag = Buffer.alloc(128);
  tag.write('TAG', 0, 'latin1');
  tag.write(title, 3, 30, 'latin1');
  tag.write(artist, 33, 30, 'latin1');
  tag.write(album, 63, 30, 'latin1');
  tag.write(year, 93, 4, 'latin1');
  tag.write(comment, 97, 30, 'latin1');
  tag[127] = 255;
  return tag;
}

/** A Vorbis comment structure: vendor, then `KEY=value` entries. */
export function vorbisComment(entries: string[], vendor = 'Xiph.Org libVorbis I 20200704'): Buffer {
  const str = (s: string) => {
    const b = Buffer.from(s, 'utf8');
    const len = Buffer.alloc(4);
    len.writeUInt32LE(b.length);
    return Buffer.concat([len, b]);
  };
  const count = Buffer.alloc(4);
  count.writeUInt32LE(entries.length);
  return Buffer.concat([str(vendor), count, ...entries.map(str)]);
}

function flacBlock(type: number, data: Buffer, last: boolean): Buffer {
  const head = Buffer.from([
    (last ? 0x80 : 0) | type,
    (data.length >> 16) & 0xff,
    (data.length >> 8) & 0xff,
    data.length & 0xff,
  ]);
  return Buffer.concat([head, data]);
}

/** A FLAC start: STREAMINFO, a VORBIS_COMMENT, optionally a PICTURE, then `audio` bytes. */
export function flacWith(entries: string[], { picture = false, audio = 64 } = {}): Buffer {
  return Buffer.concat([
    Buffer.from('fLaC'),
    flacBlock(0, Buffer.alloc(34), false),
    flacBlock(4, vorbisComment(entries, 'reference libFLAC 1.4.3 20230623'), !picture),
    ...(picture ? [flacBlock(6, Buffer.alloc(40), true)] : []),
    Buffer.alloc(audio),
  ]);
}

/**
 * An Ogg stream whose packets are laced into pages of at most `segmentsPerPage` segments, so
 * a long packet spans pages. CRCs are left at 0: the reader doesn't check them.
 */
export function oggPages(packets: Buffer[], segmentsPerPage = 255, serial = 0x1234): Buffer {
  const segments: { data: Buffer }[] = [];
  for (const packet of packets) {
    let offset = 0;
    for (;;) {
      const size = Math.min(255, packet.length - offset);
      segments.push({ data: packet.subarray(offset, offset + size) });
      offset += size;
      if (size < 255) break;
    }
  }
  const pages: Buffer[] = [];
  for (let i = 0, seq = 0; i < segments.length; i += segmentsPerPage, seq++) {
    const group = segments.slice(i, i + segmentsPerPage);
    const header = Buffer.alloc(27);
    header.write('OggS', 0, 'latin1');
    header[5] = seq === 0 ? 0x02 : 0;
    header.writeUInt32LE(serial, 14);
    header.writeUInt32LE(seq, 18);
    header[26] = group.length;
    pages.push(header, Buffer.from(group.map((s) => s.data.length)), ...group.map((s) => s.data));
  }
  return Buffer.concat(pages);
}

export function wavWith(chunks: Buffer[]): Buffer {
  const fmt = Buffer.alloc(16);
  fmt.writeUInt16LE(1, 0);
  fmt.writeUInt16LE(1, 2);
  fmt.writeUInt32LE(8000, 4);
  fmt.writeUInt32LE(8000, 8);
  fmt.writeUInt16LE(1, 12);
  fmt.writeUInt16LE(8, 14);
  return riff('WAVE', [riffChunk('fmt ', fmt), ...chunks, riffChunk('data', Buffer.alloc(8, 0x80))]);
}

/** A `LIST` `INFO` chunk of NUL-terminated texts. */
export function wavInfo(entries: [string, string][]): Buffer {
  return riffChunk(
    'LIST',
    Buffer.concat([
      Buffer.from('INFO'),
      ...entries.map(([id, text]) => riffChunk(id, Buffer.from(`${text}\0`, 'latin1'))),
    ]),
  );
}

export { riffChunk };
