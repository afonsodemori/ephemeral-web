import { crc32, deflateSync } from 'node:zlib';

// Tiny images for upload tests. Detection reads only the leading bytes
// (server/utils/file-types.ts), but the PNG, GIF and WebP are complete, valid images.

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

/**
 * An AVIF header: an `ftyp` box whose brands are `major`, then `compatible`.
 * The defaults match what encoders write (major `avif`).
 */
export function avif(major = 'avif', compatible: string[] = ['avif', 'mif1', 'miaf']): Buffer {
  const size = 16 + 4 * compatible.length;
  const box = Buffer.alloc(size);
  box.writeUInt32BE(size, 0);
  box.write('ftyp', 4, 'ascii');
  box.write(major, 8, 'ascii');
  // Minor version (offset 12) stays 0.
  compatible.forEach((brand, i) => box.write(brand, 16 + 4 * i, 'ascii'));
  return box;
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
