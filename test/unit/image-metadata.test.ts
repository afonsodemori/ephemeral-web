import { crc32 } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { MalformedImageError, stripImageMetadata } from '../../server/utils/image-metadata';
import {
  avif,
  gif,
  GPS_LATITUDE,
  JPEG_ADOBE,
  JPEG_APP0,
  JPEG_DQT,
  JPEG_ICC,
  JPEG_SCAN,
  JPEG_SOF0,
  jpeg,
  jpegSegment,
  jpegWithMetadata,
  exifPayload,
  png,
  pngChunk,
  webp,
} from '../helpers/files';

const strip = (bytes: Buffer, mime: string) => Buffer.from(stripImageMetadata(bytes, mime));
const contains = (bytes: Buffer, needle: string | Buffer) => bytes.includes(needle);

const SOI = Buffer.from([0xff, 0xd8]);

/** The minimal Exif segment the stripper writes back: big-endian, one IFD, only the Orientation. */
function orientationSegment(orientation: number): Buffer {
  return Buffer.from([
    0xff,
    0xe1,
    0x00,
    0x22,
    ...Buffer.from('Exif\0\0MM', 'latin1'),
    0x00,
    0x2a,
    0x00,
    0x00,
    0x00,
    0x08,
    0x00,
    0x01,
    0x01,
    0x12,
    0x00,
    0x03,
    0x00,
    0x00,
    0x00,
    0x01,
    0x00,
    orientation,
    0x00,
    0x00,
    0x00,
    0x00,
    0x00,
    0x00,
  ]);
}

/** The markers before SOS. */
function jpegMarkers(bytes: Buffer): number[] {
  const markers: number[] = [];
  let pos = 2;
  while (bytes[pos + 1] !== 0xda) {
    markers.push(bytes[pos + 1]!);
    pos += 2 + bytes.readUInt16BE(pos + 2);
  }
  return markers;
}

describe('stripImageMetadata: JPEG', () => {
  it('drops Exif, XMP, IPTC, other APPn and comments, and keeps Orientation 6 in a minimal Exif', () => {
    const out = strip(jpegWithMetadata({ orientation: 6 }), 'image/jpeg');

    expect(out).toEqual(
      Buffer.concat([SOI, JPEG_APP0, orientationSegment(6), JPEG_ICC, JPEG_ADOBE, JPEG_DQT, JPEG_SOF0, JPEG_SCAN]),
    );
    expect(contains(out, GPS_LATITUDE)).toBe(false);
    expect(contains(out, 'TestCam')).toBe(false);
    expect(contains(out, 'xmpmeta')).toBe(false);
    // Everything from SOS to EOI is unchanged.
    expect(out.subarray(out.length - JPEG_SCAN.length)).toEqual(JPEG_SCAN);
  });

  it('keeps its own minimal Exif when stripped again', () => {
    const once = strip(jpegWithMetadata({ orientation: 6 }), 'image/jpeg');

    expect(strip(once, 'image/jpeg')).toEqual(once);
  });

  it('reads the Orientation from little-endian Exif', () => {
    const out = strip(jpegWithMetadata({ orientation: 3, littleEndian: true }), 'image/jpeg');

    expect(contains(out, orientationSegment(3))).toBe(true);
    expect(contains(out, GPS_LATITUDE)).toBe(false);
  });

  it.each([
    ['no Orientation', undefined],
    ['Orientation 1', 1],
  ])('writes no APP1 at all with %s', (_, orientation) => {
    const out = strip(jpegWithMetadata({ orientation }), 'image/jpeg');

    expect(jpegMarkers(out)).toEqual([0xe0, 0xe2, 0xee, 0xdb, 0xc0]);
    expect(contains(out, 'Exif')).toBe(false);
    expect(contains(out, GPS_LATITUDE)).toBe(false);
  });

  it('puts the Exif right after SOI when there is no APP0', () => {
    const input = Buffer.concat([SOI, jpegSegment(0xe1, exifPayload({ orientation: 8 })), JPEG_DQT, JPEG_SCAN]);

    expect(strip(input, 'image/jpeg')).toEqual(Buffer.concat([SOI, orientationSegment(8), JPEG_DQT, JPEG_SCAN]));
  });

  it('keeps a stream without a scan (SOI, tables, EOI) as is', () => {
    expect(strip(jpeg(), 'image/jpeg')).toEqual(jpeg());
  });

  it.each([
    ['cut inside a segment', jpegWithMetadata().subarray(0, 40)],
    ['cut before SOS', jpegWithMetadata().subarray(0, jpegWithMetadata().length - JPEG_SCAN.length)],
    ['a segment length past the end', Buffer.concat([SOI, Buffer.from([0xff, 0xe1, 0xff, 0xff, 0x00])])],
    ['garbage between segments', Buffer.concat([SOI, JPEG_APP0, Buffer.from([0x00, 0x01]), JPEG_SCAN])],
    ['no SOI', JPEG_SCAN],
  ])('throws on a truncated or broken JPEG: %s', (_, input) => {
    expect(() => stripImageMetadata(input, 'image/jpeg')).toThrow(MalformedImageError);
  });
});

describe('stripImageMetadata: PNG', () => {
  const signature = png().subarray(0, 8);
  const [ihdr, idat, iend] = [png().subarray(8, 33), png().subarray(33, png().length - 12), png().subarray(-12)];
  const phys = pngChunk('pHYs', Buffer.from([0, 0, 0x0b, 0x13, 0, 0, 0x0b, 0x13, 1]));

  it('drops tEXt, zTXt, iTXt, eXIf and tIME and keeps the other chunks byte for byte', () => {
    const input = Buffer.concat([
      signature,
      ihdr,
      pngChunk('tEXt', Buffer.from('Author\0Someone', 'latin1')),
      pngChunk('eXIf', exifPayload({ orientation: 6 }).subarray(6)),
      phys,
      pngChunk('iTXt', Buffer.from('XML:com.adobe.xmp\0\0\0\0\0<x:xmpmeta/>', 'latin1')),
      pngChunk('zTXt', Buffer.from('Comment\0\0x', 'latin1')),
      pngChunk('tIME', Buffer.from([0x07, 0xea, 12, 6, 10, 0, 0])),
      idat,
      iend,
    ]);

    const out = strip(input, 'image/png');

    expect(out).toEqual(Buffer.concat([signature, ihdr, phys, idat, iend]));
    expect(contains(out, GPS_LATITUDE)).toBe(false);
    // Every remaining CRC is valid.
    for (let pos = 8; pos < out.length;) {
      const length = out.readUInt32BE(pos);
      expect(out.readUInt32BE(pos + 8 + length)).toBe(crc32(out.subarray(pos + 4, pos + 8 + length)));
      pos += 12 + length;
    }
  });

  it.each([
    ['a chunk length past the end', Buffer.concat([signature, Buffer.from([0x7f, 0, 0, 0]), ihdr.subarray(4)])],
    [
      'a chunk length landing mid-chunk',
      Buffer.concat([signature, Buffer.from([0, 0, 0, 5]), ihdr.subarray(4), idat, iend]),
    ],
    ['no IEND', Buffer.concat([signature, ihdr, idat])],
  ])('throws on %s', (_, input) => {
    expect(() => stripImageMetadata(input, 'image/png')).toThrow(MalformedImageError);
  });
});

describe('stripImageMetadata: WebP', () => {
  function chunk(type: string, data: Buffer): Buffer {
    const head = Buffer.alloc(8);
    head.write(type, 0, 'ascii');
    head.writeUInt32LE(data.length, 4);
    return Buffer.concat([head, data, Buffer.alloc(data.length % 2)]);
  }
  function riff(chunks: Buffer[]): Buffer {
    const body = Buffer.concat([Buffer.from('WEBP'), ...chunks]);
    const head = Buffer.from('RIFF\0\0\0\0', 'latin1');
    head.writeUInt32LE(body.length, 4);
    return Buffer.concat([head, body]);
  }
  const vp8x = (flags: number) => chunk('VP8X', Buffer.from([flags, 0, 0, 0, 0, 0, 0, 0, 0, 0]));
  const image = webp().subarray(12); // the VP8L chunk
  const iccp = chunk('ICCP', Buffer.from('fake-profile'));
  /** Rewrites the size of the chunk at `offset`. */
  const withChunkSize = (bytes: Buffer, offset: number, size: number) => {
    bytes.writeUInt32LE(size, offset + 4);
    return bytes;
  };

  it('drops EXIF and XMP, clears their flags and rewrites the RIFF size', () => {
    const input = riff([
      vp8x(0x20 | 0x08 | 0x04),
      iccp,
      image,
      chunk('EXIF', exifPayload({ orientation: 6 }).subarray(6)),
      chunk('XMP ', Buffer.from('<x:xmpmeta>odd</x:xmpmeta>!')),
    ]);

    const out = strip(input, 'image/webp');

    expect(out).toEqual(riff([vp8x(0x20), iccp, image]));
    expect(out.readUInt32LE(4)).toBe(out.length - 8);
    expect(contains(out, GPS_LATITUDE)).toBe(false);
  });

  it('keeps a simple WebP without VP8X as is', () => {
    expect(strip(webp(), 'image/webp')).toEqual(webp());
  });

  it.each([
    ['a RIFF size past the end', webp().subarray(0, 30)],
    ['a chunk size past the RIFF size', withChunkSize(riff([vp8x(0), chunk('VP8L', Buffer.alloc(4))]), 30, 100)],
  ])('throws on %s', (_, input) => {
    expect(() => stripImageMetadata(input, 'image/webp')).toThrow(MalformedImageError);
  });
});

describe('stripImageMetadata: GIF', () => {
  const head = gif().subarray(0, 19); // header, screen descriptor, 2-color global table
  const body = gif().subarray(19); // graphic control extension, image, trailer
  const netscape = Buffer.concat([
    Buffer.from([0x21, 0xff, 0x0b]),
    Buffer.from('NETSCAPE2.0'),
    Buffer.from([0x03, 0x01, 0x00, 0x00, 0x00]),
  ]);
  const comment = Buffer.concat([Buffer.from([0x21, 0xfe, 0x0c]), Buffer.from('Shot in Rome'), Buffer.from([0x00])]);
  // XMP is stored raw, then a "magic trailer" that makes any sub-block walk land on the terminator.
  const magicTrailer = Buffer.from([0x01, ...Array.from({ length: 256 }, (_, i) => 0xff - i), 0x00]);
  const xmp = Buffer.concat([
    Buffer.from([0x21, 0xff, 0x0b]),
    Buffer.from('XMP DataXMP'),
    Buffer.from('<x:xmpmeta><exif:GPSLatitude>41,53.9N</exif:GPSLatitude></x:xmpmeta>'),
    magicTrailer,
  ]);

  it('drops comments and XMP and keeps the loop extension and the image', () => {
    const out = strip(Buffer.concat([head, netscape, comment, xmp, body]), 'image/gif');

    expect(out).toEqual(Buffer.concat([head, netscape, body]));
  });

  it('accepts a GIF without its trailer', () => {
    const input = gif().subarray(0, gif().length - 1);

    expect(strip(input, 'image/gif')).toEqual(input);
  });

  it.each([
    ['cut inside the image data', gif().subarray(0, gif().length - 3)],
    ['an unknown block', Buffer.concat([head, Buffer.from([0x99]), body])],
  ])('throws on %s', (_, input) => {
    expect(() => stripImageMetadata(input, 'image/gif')).toThrow(MalformedImageError);
  });
});

describe('stripImageMetadata: other types', () => {
  it('returns AVIF unchanged', () => {
    const input = avif();

    expect(stripImageMetadata(input, 'image/avif')).toBe(input);
  });
});
