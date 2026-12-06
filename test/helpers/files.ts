import { crc32, deflateSync, gzipSync } from 'node:zlib';

// Tiny files for upload tests. Detection reads only the leading bytes
// (server/utils/file-types.ts), but the PNG, GIF and WebP are complete, valid images.
// The videos and most audio files are only their headers: they don't play (the WAV does).

export function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** A valid 1×1 RGBA PNG. */
export function png(): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(1, 0); // width
  header.writeUInt32BE(1, 4); // height
  header.set([8, 6, 0, 0, 0], 8); // 8-bit RGBA, default compression, filter and interlace
  const pixels = deflateSync(Buffer.from([0, 0xff, 0x80, 0x00, 0xff])); // filter byte + one pixel

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', pixels),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/** A JPEG start: SOI, then a JFIF APP0 segment and EOI. Enough for detection. */
export function jpeg(): Buffer {
  return Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00,
    0x00, 0xff, 0xd9,
  ]);
}

/** A valid 1×1 GIF89a. */
export function gif(): Buffer {
  return Buffer.from('R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==', 'base64');
}

/** A valid 1×1 lossless WebP. */
export function webp(): Buffer {
  return Buffer.from('UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==', 'base64');
}

/** An `ftyp` box (ISO base media: MP4, MOV, AVIF…) whose brands are `major`, then `compatible`. */
export function ftyp(major: string, compatible: string[]): Buffer {
  const size = 16 + 4 * compatible.length;
  const box = Buffer.alloc(size);
  box.writeUInt32BE(size, 0);
  box.write('ftyp', 4, 'ascii');
  box.write(major, 8, 'ascii');
  // Minor version (offset 12) stays 0.
  compatible.forEach((brand, i) => box.write(brand, 16 + 4 * i, 'ascii'));
  return box;
}

/**
 * An AVIF header: an `ftyp` box whose brands are `major`, then `compatible`.
 * The defaults match what encoders write (major `avif`).
 */
export function avif(major = 'avif', compatible: string[] = ['avif', 'mif1', 'miaf']): Buffer {
  return ftyp(major, compatible);
}

/** Bytes that differ from their neighbours (0, 1, … 250, 0, …), so a range can be checked. */
export function pattern(length: number): Buffer {
  return Buffer.from(Array.from({ length }, (_, i) => i % 251));
}

/**
 * An MP4 start: an `ftyp` box (major `isom` by default, as ffmpeg writes it), then `padding`
 * patterned bytes. Detection reads only the box; it doesn't need to play.
 */
export function mp4(major = 'isom', padding = 0): Buffer {
  return Buffer.concat([ftyp(major, [major, 'iso2', 'avc1', 'mp41']), pattern(padding)]);
}

/** A MOV start, as an iPhone writes it: `ftyp qt  `. */
export function mov(): Buffer {
  return ftyp('qt  ', ['qt  ']);
}

/** An EBML element: its ID (with the length bit), a 1-byte size, the data. */
function ebmlElement(id: number[], data: Buffer): Buffer {
  return Buffer.concat([Buffer.from(id), Buffer.from([0x80 | data.length]), data]);
}

/**
 * A WebM or Matroska start: the EBML header with its `docType`, then a Segment of unknown size.
 * `sizeLength` is the header size's length: 1 byte (browsers' MediaRecorder) or 8 (ffmpeg, mkvmerge).
 */
export function ebml(docType = 'webm', { sizeLength = 1 }: { sizeLength?: 1 | 8 } = {}): Buffer {
  const body = Buffer.concat([
    ebmlElement([0x42, 0x86], Buffer.from([1])), // EBMLVersion
    ebmlElement([0x42, 0xf7], Buffer.from([1])), // EBMLReadVersion
    ebmlElement([0x42, 0xf2], Buffer.from([4])), // EBMLMaxIDLength
    ebmlElement([0x42, 0xf3], Buffer.from([8])), // EBMLMaxSizeLength
    ebmlElement([0x42, 0x82], Buffer.from(docType, 'ascii')), // DocType
    ebmlElement([0x42, 0x87], Buffer.from([4])), // DocTypeVersion
    ebmlElement([0x42, 0x85], Buffer.from([2])), // DocTypeReadVersion
  ]);
  const size =
    sizeLength === 1 ? Buffer.from([0x80 | body.length]) : Buffer.from([0x01, 0, 0, 0, 0, 0, 0, body.length]);
  const segment = Buffer.from([0x18, 0x53, 0x80, 0x67, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]);
  return Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), size, body, segment]);
}

// --- Audio (#74): only what detection reads, plus padding so a range can be checked -------

/** An MPEG-1 Layer III frame header: 128 kbit/s (`9`), 44.1 kHz, no padding, stereo. */
export const MP3_FRAME = [0xff, 0xfb, 0x90, 0x64];

/** An MP3 start: an ID3v2.4 tag (empty), or a bare frame header with `id3: false`. */
export function mp3({ id3 = true, padding = 0 }: { id3?: boolean; padding?: number } = {}): Buffer {
  const tag = id3 ? Buffer.from([...Buffer.from('ID3'), 4, 0, 0, 0, 0, 0, 0]) : Buffer.alloc(0);
  return Buffer.concat([tag, Buffer.from(MP3_FRAME), pattern(padding)]);
}

/** An M4A start, as a phone's voice recorder writes it: `ftyp M4A `. */
export function m4a(): Buffer {
  return ftyp('M4A ', ['M4A ', 'mp42', 'isom']);
}

/**
 * An Ogg file's first page (`OggS`, version 0, beginning of stream) carrying one packet
 * that starts with `codec`'s identification header. CRC left at 0: detection doesn't check it.
 */
export function ogg(codec: 'vorbis' | 'opus' | 'theora'): Buffer {
  const packet = {
    vorbis: Buffer.from('\x01vorbis\0\0\0\0\x02\x44\xac\0\0', 'latin1'),
    opus: Buffer.from('OpusHead\x01\x02\x38\x01\x80\xbb\0\0\0\0\0', 'latin1'),
    theora: Buffer.from('\x80theora\x03\x02\x01', 'latin1'),
  }[codec];
  const header = Buffer.alloc(28);
  header.write('OggS', 0, 'ascii');
  header[5] = 0x02; // beginning of stream
  header[26] = 1; // one segment…
  header[27] = packet.length; // …holding the whole packet
  return Buffer.concat([header, packet]);
}

/** A complete, silent WAV: 8-bit mono PCM at 8 kHz, `samples` long. */
export function wav(samples = 8): Buffer {
  const fmt = Buffer.alloc(16);
  fmt.writeUInt16LE(1, 0); // PCM
  fmt.writeUInt16LE(1, 2); // mono
  fmt.writeUInt32LE(8000, 4); // sample rate
  fmt.writeUInt32LE(8000, 8); // byte rate
  fmt.writeUInt16LE(1, 12); // block align
  fmt.writeUInt16LE(8, 14); // bits per sample
  const chunk = (id: string, data: Buffer) => {
    const head = Buffer.alloc(8);
    head.write(id, 0, 'ascii');
    head.writeUInt32LE(data.length, 4);
    return Buffer.concat([head, data]);
  };
  const body = Buffer.concat([Buffer.from('WAVE'), chunk('fmt ', fmt), chunk('data', Buffer.alloc(samples, 0x80))]);
  const riff = Buffer.alloc(8);
  riff.write('RIFF', 0, 'ascii');
  riff.writeUInt32LE(body.length, 4);
  return Buffer.concat([riff, body]);
}

/** A FLAC start: `fLaC`, then a last-metadata-block STREAMINFO header (its 34 bytes zeroed). */
export function flac(): Buffer {
  return Buffer.concat([Buffer.from('fLaC'), Buffer.from([0x80, 0, 0, 34]), Buffer.alloc(34)]);
}

// --- Images carrying metadata (test/unit/image-metadata.test.ts) ---------------------

/** A JPEG segment: marker, length, payload. */
export function jpegSegment(marker: number, payload: Buffer): Buffer {
  const head = Buffer.from([0xff, marker, 0, 0]);
  head.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([head, payload]);
}

/** A latitude no other bytes in the fixtures contain, to check that GPS data is gone. */
export const GPS_LATITUDE = Buffer.from([0x13, 0x57, 0x9b, 0xdf, 0x00, 0x00, 0x00, 0x01]);

/**
 * An Exif payload (`Exif\0\0` + TIFF): IFD0 with Make, an optional Orientation and a
 * pointer to a GPS IFD holding GPSLatitudeRef and GPSLatitude (GPS_LATITUDE, three times).
 */
export function exifPayload({ orientation, littleEndian = false }: { orientation?: number; littleEndian?: boolean }) {
  const le = littleEndian;
  const u16 = (v: number) => {
    const b = Buffer.alloc(2);
    if (le) b.writeUInt16LE(v);
    else b.writeUInt16BE(v);
    return b;
  };
  const u32 = (v: number) => {
    const b = Buffer.alloc(4);
    if (le) b.writeUInt32LE(v);
    else b.writeUInt32BE(v);
    return b;
  };
  const entry = (tag: number, type: number, count: number, value: Buffer) =>
    Buffer.concat([u16(tag), u16(type), u32(count), Buffer.concat([value, Buffer.alloc(4)]).subarray(0, 4)]);

  const ifd0Entries = 2 + (orientation === undefined ? 0 : 1);
  const ifd0Size = 2 + 12 * ifd0Entries + 4;
  const makeOffset = 8 + ifd0Size;
  const make = Buffer.from('TestCam SN-0042\0', 'ascii');
  const gpsOffset = makeOffset + make.length;
  const gpsSize = 2 + 12 * 2 + 4;
  const latitudeOffset = gpsOffset + gpsSize;

  const ifd0 = Buffer.concat([
    u16(ifd0Entries),
    entry(0x010f, 2, make.length, u32(makeOffset)), // Make
    ...(orientation === undefined ? [] : [entry(0x0112, 3, 1, u16(orientation))]),
    entry(0x8825, 4, 1, u32(gpsOffset)), // GPS IFD pointer
    u32(0),
  ]);
  const gps = Buffer.concat([
    u16(2),
    entry(0x0001, 2, 2, Buffer.from('N\0')), // GPSLatitudeRef
    entry(0x0002, 5, 3, u32(latitudeOffset)), // GPSLatitude, three rationals
    u32(0),
  ]);
  const tiff = Buffer.concat([
    Buffer.from(le ? 'II' : 'MM', 'ascii'),
    u16(42),
    u32(8),
    ifd0,
    make,
    gps,
    GPS_LATITUDE,
    GPS_LATITUDE,
    GPS_LATITUDE,
  ]);
  return Buffer.concat([Buffer.from('Exif\0\0', 'ascii'), tiff]);
}

/** SOS through EOI: a scan header, entropy-coded bytes (with a stuffed 0xFF and a restart marker), EOI. */
export const JPEG_SCAN = Buffer.from([
  0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56, 0xff, 0xd9,
]);

export const JPEG_APP0 = jpegSegment(0xe0, Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0', 'latin1'));
export const JPEG_ICC = jpegSegment(0xe2, Buffer.from('ICC_PROFILE\0\x01\x01fake-profile', 'latin1'));
export const JPEG_ADOBE = jpegSegment(0xee, Buffer.from('Adobe\0\x64\0\0\0\0\x01', 'latin1'));
export const JPEG_DQT = jpegSegment(0xdb, Buffer.concat([Buffer.from([0x00]), Buffer.alloc(64, 1)]));
export const JPEG_SOF0 = jpegSegment(0xc0, Buffer.from([0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00]));

/** A JPEG with Exif (GPS, camera, optional Orientation), XMP, IPTC and a comment around the kept segments. */
export function jpegWithMetadata(options: { orientation?: number; littleEndian?: boolean } = {}): Buffer {
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    JPEG_APP0,
    jpegSegment(0xe1, exifPayload(options)),
    jpegSegment(0xe1, Buffer.from('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta>GPS</x:xmpmeta>', 'latin1')),
    JPEG_ICC,
    jpegSegment(0xe2, Buffer.from('MPF\0fake-index', 'latin1')),
    jpegSegment(0xed, Buffer.from('Photoshop 3.0\x008BIM fake-iptc', 'latin1')),
    JPEG_ADOBE,
    jpegSegment(0xfe, Buffer.from('Shot on a TestCam', 'latin1')),
    JPEG_DQT,
    JPEG_SOF0,
    JPEG_SCAN,
  ]);
}

/** A minimal one-page PDF. Detection reads only `%PDF-`; the rest keeps it a real file. */
export function pdf(): Buffer {
  return Buffer.from(
    [
      '%PDF-1.7',
      '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
      '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
      '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 72 72] >> endobj',
      'trailer << /Root 1 0 R >>',
      '%%EOF',
      '',
    ].join('\n'),
    'latin1',
  );
}

/** A zip holding one stored (uncompressed) file, or an empty zip (only its end of central directory record). */
export function zip(
  entry: { name: string; data: Buffer } | null = { name: 'hello.txt', data: Buffer.from('hello\n') },
) {
  const end = (count: number, size: number, offset: number) => {
    const record = Buffer.alloc(22);
    record.writeUInt32LE(0x06054b50, 0);
    record.writeUInt16LE(count, 8);
    record.writeUInt16LE(count, 10);
    record.writeUInt32LE(size, 12);
    record.writeUInt32LE(offset, 16);
    return record;
  };
  if (!entry) return end(0, 0, 0);

  const name = Buffer.from(entry.name, 'utf8');
  const crc = crc32(entry.data);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(10, 4); // version needed
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(entry.data.length, 18);
  local.writeUInt32LE(entry.data.length, 22);
  local.writeUInt16LE(name.length, 26);

  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4); // version made by
  central.writeUInt16LE(10, 6); // version needed
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(entry.data.length, 20);
  central.writeUInt32LE(entry.data.length, 24);
  central.writeUInt16LE(name.length, 28);

  const body = Buffer.concat([local, name, entry.data]);
  const directory = Buffer.concat([central, name]);
  return Buffer.concat([body, directory, end(1, directory.length, body.length)]);
}

/** A tar holding one file: a ustar header (POSIX or GNU magic), the data padded to 512 bytes, two zero blocks. */
export function tar({
  name = 'hello.txt',
  data = Buffer.from('hello\n'),
  gnu = false,
}: { name?: string; data?: Buffer; gnu?: boolean } = {}) {
  const header = Buffer.alloc(512);
  header.write(name, 0, 'utf8');
  header.write('0000644\0', 100, 'ascii');
  header.write('0000000\0', 108, 'ascii');
  header.write('0000000\0', 116, 'ascii');
  header.write(`${data.length.toString(8).padStart(11, '0')}\0`, 124, 'ascii');
  header.write('00000000000\0', 136, 'ascii');
  header.write('0', 156, 'ascii');
  header.write(gnu ? 'ustar  \0' : 'ustar\x0000', 257, 'latin1');
  header.fill(0x20, 148, 156); // the checksum counts its own field as spaces
  const checksum = header.reduce((sum, byte) => sum + byte, 0);
  header.write(`${checksum.toString(8).padStart(6, '0')}\0 `, 148, 'ascii');

  const padded = Buffer.alloc(Math.ceil(data.length / 512) * 512);
  data.copy(padded);
  return Buffer.concat([header, padded, Buffer.alloc(1024)]);
}

/** A gzip of `data` (a tar by default: a `.tar.gz`). */
export function gzip(data: Buffer = tar()): Buffer {
  return gzipSync(data);
}

/** An empty bzip2 stream: `BZh9`, the end-of-stream magic and a zero CRC. */
export function bzip2(): Buffer {
  return Buffer.from([0x42, 0x5a, 0x68, 0x39, 0x17, 0x72, 0x45, 0x38, 0x50, 0x90, 0x00, 0x00, 0x00, 0x00]);
}

/** The start of a bzip2 stream with data: `BZh9` and the first block's magic. Only a header. */
export function bzip2Block(): Buffer {
  return Buffer.from([0x42, 0x5a, 0x68, 0x39, 0x31, 0x41, 0x59, 0x26, 0x53, 0x59, ...pattern(32)]);
}

/** An xz stream header (magic, flags, CRC32). Only a header. */
export function xz(): Buffer {
  return Buffer.from([0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00, 0x00, 0x04, 0xe6, 0xd6, 0xb4, 0x46, ...pattern(32)]);
}

/** A 7z signature header (magic, version 0.4). Only a header. */
export function sevenZip(): Buffer {
  return Buffer.from([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c, 0x00, 0x04, ...pattern(32)]);
}
