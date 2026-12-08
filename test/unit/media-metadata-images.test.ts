import { describe, expect, it } from 'vitest';
import { bytesSource, metadataRows, readMediaMetadata, type MediaMetadata } from '../../shared/media-metadata';
import { exifOrientation } from '../../shared/media-metadata/exif';
import { avif, ftyp, gif, jpeg, jpegSegment, jpegWithMetadata, png, pngChunk, webp } from '../helpers/files';
import { exifSegment, gifWith, jpegWith, photoTiff, pngWith, tiff, webpWith } from '../helpers/metadata';

const read = async (bytes: Buffer) => readMediaMetadata(bytesSource(bytes));

async function metadataOf(bytes: Buffer): Promise<MediaMetadata> {
  const { metadata } = await read(bytes);
  expect(metadata).not.toBeNull();
  return metadata!;
}

const rowsOf = async (bytes: Buffer) => metadataRows(await metadataOf(bytes));

describe('Exif in a JPEG', () => {
  it.each([false, true])('reads a phone photo’s position, camera, dates and lens (little-endian: %s)', async (le) => {
    const m = await metadataOf(jpegWith(exifSegment(photoTiff({ littleEndian: le }))));

    expect(m.location!.latitude).toBeCloseTo(41.38878, 4);
    expect(m.location!.longitude).toBeCloseTo(2.17, 4);
    expect(m.location!.altitude).toBe(35);
    expect(m.camera).toBe('Apple iPhone 15 Pro');
    expect(m.date).toBe('2026:11:29 18:42:07'); // DateTimeOriginal beats DateTime
    expect(m.lens).toBe('Apple iPhone 15 Pro back camera 6.86mm f/1.78');
    expect(m.software).toBe('17.1.2');
    expect(m.other).toEqual(['metadata.other.cameraSettings']);
  });

  it('signs a southern and western position', async () => {
    const { location } = await metadataOf(jpegWith(exifSegment(photoTiff({ south: true, west: true }))));
    expect(location!.latitude).toBeCloseTo(-41.38878, 4);
    expect(location!.longitude).toBeCloseTo(-2.17, 4);
  });

  it('lists the rows the box shows, in order', async () => {
    const rows = await rowsOf(jpegWith(exifSegment(photoTiff())));
    expect(rows).toEqual([
      { label: 'metadata.location', value: '41.38878, 2.17000 (35 m)' },
      { label: 'metadata.date', value: '2026:11:29 18:42:07' },
      { label: 'metadata.camera', value: 'Apple iPhone 15 Pro' },
      { label: 'metadata.lens', value: 'Apple iPhone 15 Pro back camera 6.86mm f/1.78' },
      { label: 'metadata.software', value: '17.1.2' },
      { label: 'metadata.also', valueKeys: ['metadata.other.cameraSettings'] },
    ]);
  });

  it('reads owner, serial number, copyright, a description and a UserComment', async () => {
    const t = tiff({
      ifd0: [
        { tag: 0x010e, ascii: 'Beach day' },
        { tag: 0x013b, ascii: 'Jane Doe' },
        { tag: 0x8298, ascii: '(c) Jane' },
      ],
      exif: [
        { tag: 0xa431, ascii: 'SN-998877' },
        { tag: 0x9286, type: 7, bytes: Buffer.from('ASCII\0\0\0Sunset at the pier', 'latin1') },
      ],
    });
    const m = await metadataOf(jpegWith(exifSegment(t)));
    expect(m).toMatchObject({
      description: 'Beach day',
      owner: 'Jane Doe',
      copyright: '(c) Jane',
      serialNumber: 'SN-998877',
      comment: 'Sunset at the pier',
    });
    expect(m.other).toEqual([]);
  });

  it('lists XMP, IPTC, other APPn segments, a comment and GPS data without a position', async () => {
    // jpegWithMetadata(): Make "TestCam SN-0042", a GPS latitude with no longitude, XMP, MPF, IPTC, a comment.
    const m = await metadataOf(jpegWithMetadata());
    expect(m.camera).toBe('TestCam SN-0042');
    expect(m.comment).toBe('Shot on a TestCam');
    expect(m.location).toBeUndefined();
    expect(m.other).toEqual(
      expect.arrayContaining([
        'metadata.other.gps',
        'metadata.other.xmp',
        'metadata.other.metadata',
        'metadata.other.iptc',
      ]),
    );
  });

  it('counts an Exif holding only the Orientation as nothing: the stripper keeps it anyway', async () => {
    const t = tiff({ ifd0: [{ tag: 0x0112, short: 6 }] });
    expect(await rowsOf(jpegWith(exifSegment(t)))).toEqual([]);
    expect(exifOrientation(t)).toBe(6);
  });

  it('keeps what it read before a broken IFD, and never throws on a broken TIFF', async () => {
    const broken = photoTiff();
    broken.writeUInt32BE(0xfffffff0, 4); // IFD0 out of bounds
    expect(await rowsOf(jpegWith(exifSegment(broken)))).toEqual([]);
    expect(await rowsOf(jpegWith(exifSegment(Buffer.from('MM\0\x2a', 'latin1'))))).toEqual([]);
    expect(exifOrientation(Buffer.from('nonsense'))).toBeUndefined();
  });

  it('finds nothing in a plain JPEG, and an ICC profile isn’t metadata', async () => {
    expect(await rowsOf(jpeg())).toEqual([]);
    expect(await rowsOf(jpegWith(jpegSegment(0xe2, Buffer.from('ICC_PROFILE\0\x01\x01data', 'latin1'))))).toEqual([]);
  });

  it('gives up on a truncated JPEG', async () => {
    expect(await read(jpegWith(exifSegment(photoTiff())).subarray(0, 40))).toEqual({ format: 'jpeg', metadata: null });
  });
});

describe('PNG', () => {
  it('reads eXIf and text chunks, lists other text and XMP, and the modification time', async () => {
    const time = Buffer.from([0x07, 0xea, 11, 29, 18, 42, 7]);
    const m = await metadataOf(
      pngWith(
        pngChunk('eXIf', photoTiff()),
        pngChunk('tEXt', Buffer.from('Software\0gnome-screenshot', 'latin1')),
        pngChunk('tEXt', Buffer.from('Raw profile type exif\0abc', 'latin1')),
        pngChunk('iTXt', Buffer.from('XML:com.adobe.xmp\0\0\0\0\0<x:xmpmeta/>', 'latin1')),
        pngChunk('tIME', time),
      ),
    );
    expect(m.camera).toBe('Apple iPhone 15 Pro');
    expect(m.software).toBe('17.1.2'); // Exif first; the tEXt Software comes second
    expect(m.date).toBe('2026:11:29 18:42:07');
    expect(m.other).toEqual(expect.arrayContaining(['metadata.other.textChunks', 'metadata.other.xmp']));
  });

  it('reads an uncompressed iTXt as UTF-8, and dates a PNG by tIME when that’s all it has', async () => {
    const m = await metadataOf(
      pngWith(
        pngChunk('iTXt', Buffer.from('Author\0\0\0en\0\0Zoë', 'utf8')),
        pngChunk('tIME', Buffer.from([0x07, 0xea, 1, 2, 3, 4, 5])),
      ),
    );
    expect(m.owner).toBe('Zoë');
    expect(m.date).toBe('2026-01-02 03:04:05');
  });

  it('finds nothing in a plain PNG', async () => {
    expect(await rowsOf(png())).toEqual([]);
  });
});

describe('WebP and GIF', () => {
  it('reads a WebP’s EXIF (with or without its Exif header) and lists its XMP', async () => {
    const withHeader = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), photoTiff()]);
    for (const exif of [withHeader, photoTiff({ littleEndian: true })]) {
      const m = await metadataOf(webpWith({ exif, xmp: '<x:xmpmeta/>' }));
      expect(m.location!.latitude).toBeCloseTo(41.38878, 4);
      expect(m.other).toContain('metadata.other.xmp');
    }
    expect(await rowsOf(webp())).toEqual([]);
  });

  it('reads a GIF’s comment and lists its XMP', async () => {
    const m = await metadataOf(gifWith({ comment: 'Made by Jane', xmp: true }));
    expect(m.comment).toBe('Made by Jane');
    expect(m.other).toEqual(['metadata.other.xmp']);
    expect(await rowsOf(gif())).toEqual([]);
  });

  it('doesn’t read AVIF: the page tells the uploader it can’t be stripped', async () => {
    expect(await read(avif())).toEqual({ format: 'avif', metadata: null });
  });

  it('recognises AVIF by a compatible brand, like the server', async () => {
    expect(await read(avif('mif1', ['avif', 'miaf']))).toEqual({ format: 'avif', metadata: null });
  });

  it('keeps an HEIC an ISO BMFF file, not AVIF', async () => {
    expect((await read(ftyp('heic', ['mif1', 'heic']))).format).not.toBe('avif');
  });
});

describe('text cleanup', () => {
  it('drops control characters and caps a long value at 200 characters', async () => {
    const t = tiff({ ifd0: [{ tag: 0x013b, ascii: `Jane\x01\x02  Doe${'x'.repeat(300)}` }] });
    const { owner } = await metadataOf(jpegWith(exifSegment(t)));
    expect(owner!.startsWith('Jane Doe')).toBe(true);
    expect(owner).toHaveLength(200);
    expect(owner!.endsWith('…')).toBe(true);
  });
});
