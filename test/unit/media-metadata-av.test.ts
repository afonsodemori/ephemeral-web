import { describe, expect, it } from 'vitest';
import {
  bytesSource,
  MAX_READ_BYTES,
  metadataRows,
  readMediaMetadata,
  SNIFF_BYTES,
  type ByteSource,
  type MediaMetadata,
} from '../../shared/media-metadata';
import { MAX_MOOV_BYTES, parseIso6709 } from '../../shared/media-metadata/isobmff';
import { ebml, flac, m4a, mp3, ogg, wav } from '../helpers/files';
import {
  box,
  C,
  dataBox,
  flacWith,
  fullBox,
  hdlr,
  id3Frame,
  id3Tag,
  id3Text,
  id3v1,
  movWithMetadata,
  oggPages,
  quickTimeText,
  riffChunk,
  vorbisComment,
  wavInfo,
  wavWith,
} from '../helpers/metadata';
import { videos } from '../helpers/videos';

const read = (bytes: Buffer) => readMediaMetadata(bytesSource(bytes));

async function metadataOf(bytes: Buffer): Promise<MediaMetadata> {
  const { metadata } = await read(bytes);
  expect(metadata).not.toBeNull();
  return metadata!;
}

/** A source of `size` bytes that serves `parts` at their offsets (zeros elsewhere) and counts what's read. */
function sparseSource(size: number, parts: [number, Buffer][]): ByteSource & { bytesRead: number; reads: number } {
  const source = {
    size,
    bytesRead: 0,
    reads: 0,
    read: async (offset: number, length: number) => {
      source.reads++;
      const end = Math.min(size, offset + length);
      source.bytesRead += end - offset;
      const out = new Uint8Array(end - offset);
      for (const [at, bytes] of parts) {
        const from = Math.max(at, offset);
        const to = Math.min(at + bytes.length, end);
        if (from < to) out.set(bytes.subarray(from - at, to - at), from - offset);
      }
      return out;
    },
  };
  return source;
}

describe('ISO 6709', () => {
  it.each([
    ['+48.8566+002.3522/', 48.8566, 2.3522, undefined],
    ['-33.8688+151.2093+012.5/', -33.8688, 151.2093, 12.5],
    ['+4123.33+00210.20/', 41 + 23.33 / 60, 2 + 10.2 / 60, undefined],
    ['+412319.6-0021012/', 41 + 23 / 60 + 19.6 / 3600, -(2 + 10 / 60 + 12 / 3600), undefined],
  ])('parses %s', (text, latitude, longitude, altitude) => {
    const p = parseIso6709(text)!;
    expect(p.latitude).toBeCloseTo(latitude, 6);
    expect(p.longitude).toBeCloseTo(longitude, 6);
    expect(p.altitude).toBe(altitude);
  });

  it('refuses text that isn’t a position', () => {
    expect(parseIso6709('Paris')).toBeNull();
    expect(parseIso6709('+123+45/')).toBeNull();
  });
});

describe('MP4, MOV and M4A', () => {
  it('reads an iPhone MOV’s Apple keys, its ©xyz and its timed-metadata track, with moov at the end', async () => {
    const m = await metadataOf(movWithMetadata());
    expect(m.location).toEqual({ latitude: 41.3888, longitude: 2.17, altitude: 35 });
    expect(m.camera).toBe('Apple iPhone 15 Pro');
    expect(m.software).toBe('17.1.2');
    expect(m.date).toBe('2026-11-29T18:42:07+0100');
    expect(m.other).toEqual(expect.arrayContaining(['metadata.other.timedMetadata', 'metadata.other.tags']));
  });

  it('reads iTunes-style tags in udta/meta/ilst, cover art included', async () => {
    const ilst = box(
      'ilst',
      box(`${C}nam`, dataBox('Voice memo')),
      box(`${C}ART`, dataBox('Jane Doe')),
      box(`${C}too`, dataBox('Lavf61.7.100')),
      box('covr', box('data', Buffer.from([0, 0, 0, 13, 0, 0, 0, 0, 0xff, 0xd8]))),
    );
    const moov = box('moov', box('udta', fullBox('meta', hdlr('mdir'), ilst)));
    const m = await metadataOf(Buffer.concat([m4a(), moov]));
    expect(m).toMatchObject({ title: 'Voice memo', artist: 'Jane Doe', software: 'Lavf61.7.100', coverArt: true });
    // Labels are message keys; the file's own text stays as is, cover art is a key too.
    expect(metadataRows(m)).toEqual([
      { label: 'metadata.title', value: 'Voice memo' },
      { label: 'metadata.artist', value: 'Jane Doe' },
      { label: 'metadata.software', value: 'Lavf61.7.100' },
      { label: 'metadata.coverArt', valueKeys: ['metadata.embeddedPicture'] },
    ]);
  });

  it('reads 3GPP location and string boxes', async () => {
    const loci = Buffer.concat([
      Buffer.alloc(6),
      Buffer.from('Home\0', 'utf8'),
      Buffer.from([0]),
      Buffer.from([0x00, 0x02, 0x2b, 0x85]), // longitude 2.17 (16.16)
      Buffer.from([0x00, 0x29, 0x63, 0x8e]), // latitude 41.39
      Buffer.from([0x00, 0x23, 0x00, 0x00]), // altitude 35
    ]);
    const titl = Buffer.concat([Buffer.alloc(6), Buffer.from('Birthday\0', 'utf8')]);
    const moov = box('moov', box('udta', box('loci', loci), box('titl', titl)));
    const m = await metadataOf(Buffer.concat([box('ftyp', Buffer.from('3gp4\0\0\0\0', 'latin1')), moov]));
    expect(m.place).toBe('Home');
    expect(m.title).toBe('Birthday');
    expect(m.location!.latitude).toBeCloseTo(41.39, 2);
    expect(m.location!.longitude).toBeCloseTo(2.17, 2);
  });

  it('reads the tags ffmpeg wrote into a real MP4', async () => {
    const m = await metadataOf(videos.hevcMov());
    expect(m.location).toEqual({ latitude: 48.8566, longitude: 2.3522 });
    expect(m.software).toMatch(/^Lavf/);
  });

  it('finds nothing in an MP4 with no tags', async () => {
    const moov = box('moov', fullBox('mvhd', Buffer.alloc(96)), box('trak', box('mdia', hdlr('soun'))));
    expect(metadataRows(await metadataOf(Buffer.concat([m4a(), moov])))).toEqual([]);
  });

  it('reads only the box headers and moov of a large file', async () => {
    const ftyp = box('ftyp', Buffer.from('isom\0\0\0\0isom', 'latin1'));
    const mdatSize = 400 * 1024 * 1024;
    const mdatHeader = Buffer.alloc(8);
    mdatHeader.writeUInt32BE(mdatSize, 0);
    mdatHeader.write('mdat', 4, 'latin1');
    const moov = box('moov', box('udta', quickTimeText(`${C}xyz`, '+48.8566+002.3522/')));
    const source = sparseSource(ftyp.length + mdatSize + moov.length, [
      [0, ftyp],
      [ftyp.length, mdatHeader],
      [ftyp.length + mdatSize, moov],
    ]);

    const { metadata } = await readMediaMetadata(source);

    expect(metadata!.location).toEqual({ latitude: 48.8566, longitude: 2.3522 });
    // The sniff, then the box headers and moov: never the mdat.
    expect(source.bytesRead).toBeLessThan(SNIFF_BYTES + 1024);
    expect(source.reads).toBeLessThan(10);
  });

  it('gives up on a moov over the cap, a box past the end, and a read past the total cap', async () => {
    const big = Buffer.alloc(8);
    big.writeUInt32BE(MAX_MOOV_BYTES + 16, 0);
    big.write('moov', 4, 'latin1');
    const source = sparseSource(MAX_MOOV_BYTES + 100, [
      [0, m4a()],
      [m4a().length, big],
    ]);
    expect((await readMediaMetadata(source)).metadata).toBeNull();

    const truncated = movWithMetadata().subarray(0, -10);
    expect((await read(truncated)).metadata).toBeNull();
    expect(MAX_READ_BYTES).toBeGreaterThan(MAX_MOOV_BYTES);
  });
});

describe('MP3', () => {
  it('reads ID3v2.3 text frames, a comment and cover art', async () => {
    const comm = id3Frame(
      'COMM',
      Buffer.concat([Buffer.from([0]), Buffer.from('eng'), Buffer.from('\0Recorded live', 'latin1')]),
    );
    const apic = id3Frame('APIC', Buffer.from('\0image/jpeg\0\x03\0\xff\xd8', 'latin1'));
    const tag = id3Tag([
      id3Text('TIT2', 'Morning'),
      id3Text('TPE1', 'Zoë', 1),
      id3Text('TSSE', 'LAME 3.100'),
      comm,
      apic,
    ]);
    const m = await metadataOf(Buffer.concat([tag, mp3({ id3: false, padding: 200 })]));
    expect(m).toMatchObject({
      title: 'Morning',
      artist: 'Zoë',
      software: 'LAME 3.100',
      comment: 'Recorded live',
      coverArt: true,
    });
  });

  it('reads ID3v2.4 UTF-8 frames and lists unknown ones', async () => {
    const tag = id3Tag(
      [id3Text('TALB', 'Été', 3, 4), id3Text('TDRC', '2026-11-29', 3, 4), id3Text('TXXX', 'x', 3, 4)],
      4,
    );
    const m = await metadataOf(Buffer.concat([tag, mp3({ id3: false })]));
    expect(m).toMatchObject({ album: 'Été', date: '2026-11-29' });
    expect(m.other).toEqual(['metadata.other.tags']);
  });

  it('reads an ID3v1 tag at the end of the file', async () => {
    const m = await metadataOf(
      Buffer.concat([mp3({ id3: false, padding: 500 }), id3v1({ title: 'Take 3', year: '2026' })]),
    );
    expect(m).toMatchObject({ title: 'Take 3', date: '2026' });
  });

  it('finds nothing in an MP3 with an empty tag', async () => {
    expect(metadataRows(await metadataOf(mp3({ padding: 500 })))).toEqual([]);
  });
});

describe('FLAC and Ogg', () => {
  it('reads a FLAC’s Vorbis comment and picture, and doesn’t show the vendor string', async () => {
    const m = await metadataOf(
      flacWith(['TITLE=Rain', 'ARTIST=Jane', 'LOCATION=Lisbon', 'TRACKNUMBER=2'], { picture: true }),
    );
    expect(m).toMatchObject({ title: 'Rain', artist: 'Jane', place: 'Lisbon', coverArt: true });
    expect(m.software).toBeUndefined();
    expect(m.other).toEqual(['metadata.other.tags']);
  });

  it('finds nothing in a FLAC with only STREAMINFO', async () => {
    expect(metadataRows(await metadataOf(flac()))).toEqual([]);
  });

  it('reads an Ogg Vorbis comment packet that spans pages', async () => {
    const identification = Buffer.from('\x01vorbis\0\0\0\0\x02\x44\xac\0\0', 'latin1');
    const comment = Buffer.concat([
      Buffer.from('\x03vorbis', 'latin1'),
      vorbisComment([`COMMENT=${'a'.repeat(1000)}`, 'TITLE=Walk', 'METADATA_BLOCK_PICTURE=AAAA']),
      Buffer.from([1]),
    ]);
    const m = await metadataOf(oggPages([identification, comment, Buffer.alloc(50)], 2));
    expect(m.title).toBe('Walk');
    expect(m.coverArt).toBe(true);
    expect(m.comment).toHaveLength(200);
  });

  it('reads Opus tags', async () => {
    const head = Buffer.from('OpusHead\x01\x02\x38\x01\x80\xbb\0\0\0\0\0', 'latin1');
    const tags = Buffer.concat([
      Buffer.from('OpusTags'),
      vorbisComment(['ARTIST=Jane', 'ENCODER=opusenc'], 'libopus 1.5'),
    ]);
    const m = await metadataOf(oggPages([head, tags]));
    expect(m).toMatchObject({ artist: 'Jane', software: 'opusenc' });
  });

  it('gives up on an Ogg whose comment header is missing', async () => {
    expect((await read(ogg('vorbis'))).metadata).toBeNull();
  });
});

describe('WAV', () => {
  it('reads LIST/INFO and an id3 chunk, and lists iXML', async () => {
    const m = await metadataOf(
      wavWith([
        wavInfo([
          ['INAM', 'Interview'],
          ['ICRD', '2026-11-29'],
          ['ISFT', 'Zoom H5'],
        ]),
        riffChunk('id3 ', id3Tag([id3Text('TPE1', 'Jane')])),
        riffChunk('iXML', Buffer.from('<BWFXML/>')),
      ]),
    );
    expect(m).toMatchObject({ title: 'Interview', date: '2026-11-29', software: 'Zoom H5', artist: 'Jane' });
    expect(m.other).toEqual(['metadata.other.metadata']);
  });

  it('finds nothing in a plain WAV', async () => {
    expect(metadataRows(await metadataOf(wav()))).toEqual([]);
  });
});

describe('formats the page doesn’t read', () => {
  it.each([
    ['WebM', ebml('webm'), 'matroska'],
    ['Matroska', ebml('matroska'), 'matroska'],
    ['AVI', Buffer.from('RIFF\x10\0\0\0AVI LIST', 'latin1'), 'avi'],
  ])('reports %s as unreadable', async (_, bytes, format) => {
    expect(await read(bytes)).toEqual({ format, metadata: null });
  });

  it('reports an unknown file with no format', async () => {
    expect(await read(Buffer.from('%PDF-1.7'))).toEqual({ format: null, metadata: null });
  });
});
