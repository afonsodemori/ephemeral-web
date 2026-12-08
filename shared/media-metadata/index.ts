import { isAvif } from '../utils/avif';
import { emptyMetadata, readExactly, startsWith, UnreadableError, type ByteSource, type MediaMetadata } from './common';
import { readGif, readJpeg, readPng, readWebp } from './images';
import { readMp3 } from './id3';
import { readIsoBmff } from './isobmff';
import { readFlac, readOgg } from './vorbis-comment';
import { readWav } from './wav';

// The File tab's Privacy check (#96): what a picked photo, video or audio file carries, read in
// the browser from the byte ranges each format needs. Spec: docs/specs/files.md (Metadata).
// The server strips; this only fills the box. Pure module: runs in the page and in unit tests.

export type { ByteSource, MediaMetadata, OtherKey } from './common';
export { blobSource, bytesSource } from './common';

/** The formats told apart by their magic bytes. `isobmff` is MP4, MOV, 3GP and M4A. */
export type MediaFormat =
  'jpeg' | 'png' | 'webp' | 'gif' | 'avif' | 'isobmff' | 'mp3' | 'flac' | 'ogg' | 'wav' | 'matroska' | 'avi';

export interface MediaMetadataReport {
  format: MediaFormat | null;
  /** Null when the format isn't read here (Matroska, WebM, AVI, AVIF) or couldn't be read. */
  metadata: MediaMetadata | null;
}

/** Most bytes read from one file. Past it, the file counts as unreadable. */
export const MAX_READ_BYTES = 32 * 1024 * 1024;

/** Bytes read for the sniff: the server's `DETECT_BYTES`, enough for an `ftyp` box's compatible brands. */
export const SNIFF_BYTES = 4096;

/** The format from the first bytes (up to SNIFF_BYTES), or null. Detection proper happens on the server. */
export function sniffMediaFormat(head: Uint8Array): MediaFormat | null {
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'jpeg';
  if (startsWith(head, '\x89PNG\r\n\x1a\n')) return 'png';
  if (startsWith(head, 'RIFF') && startsWith(head, 'WEBP', 8)) return 'webp';
  if (startsWith(head, 'RIFF') && startsWith(head, 'WAVE', 8)) return 'wav';
  if (startsWith(head, 'RIFF') && startsWith(head, 'AVI ', 8)) return 'avi';
  if (startsWith(head, 'GIF87a') || startsWith(head, 'GIF89a')) return 'gif';
  // The server's own AVIF test, compatible brands included (#116). HEIC stays `isobmff`.
  if (isAvif(head)) return 'avif';
  if (startsWith(head, 'ftyp', 4)) return 'isobmff';
  if (startsWith(head, 'ID3') || (head[0] === 0xff && ((head[1] ?? 0) & 0xe0) === 0xe0)) return 'mp3';
  if (startsWith(head, 'fLaC')) return 'flac';
  if (startsWith(head, 'OggS')) return 'ogg';
  if (startsWith(head, '\x1a\x45\xdf\xa3')) return 'matroska';
  return null;
}

/** Counts the bytes read and stops past MAX_READ_BYTES. */
function capped(source: ByteSource): ByteSource {
  let total = 0;
  return {
    size: source.size,
    read: async (offset, length) => {
      total += length;
      if (total > MAX_READ_BYTES) throw new UnreadableError('read cap');
      return source.read(offset, length);
    },
  };
}

/** Reads what `source` carries. Never throws: an unreadable file gives `metadata: null`. */
export async function readMediaMetadata(source: ByteSource): Promise<MediaMetadataReport> {
  let format: MediaFormat | null = null;
  try {
    const limited = capped(source);
    format = sniffMediaFormat(await limited.read(0, Math.min(source.size, SNIFF_BYTES)));
    const metadata = emptyMetadata();
    switch (format) {
      case 'jpeg':
      case 'png':
      case 'webp':
      case 'gif': {
        const bytes = await readExactly(limited, 0, source.size);
        ({ jpeg: readJpeg, png: readPng, webp: readWebp, gif: readGif })[format](bytes, metadata);
        break;
      }
      case 'isobmff':
        await readIsoBmff(limited, metadata);
        break;
      case 'mp3':
        await readMp3(limited, metadata);
        break;
      case 'flac':
        await readFlac(limited, metadata);
        break;
      case 'ogg':
        await readOgg(limited, metadata);
        break;
      case 'wav':
        await readWav(limited, metadata);
        break;
      default:
        return { format, metadata: null };
    }
    return { format, metadata };
  } catch {
    return { format, metadata: null };
  }
}

/**
 * One row of the box. `label` is a message key (`metadata.camera`) the box translates. The value is
 * either what the file carries, shown as is (`value`: a camera model, a raw EXIF date), or message
 * keys the box translates and lists (`valueKeys`: the blocks under "Also", "Embedded picture").
 */
export type MetadataRow = { label: string; value: string } | { label: string; valueKeys: string[] };

/** The box's rows, in a fixed order. Empty when there's nothing to show. */
export function metadataRows(metadata: MediaMetadata): MetadataRow[] {
  const rows: MetadataRow[] = [];
  const add = (field: string, value: string | undefined) => {
    if (value) rows.push({ label: `metadata.${field}`, value });
  };
  const { location } = metadata;
  if (location) {
    const position = `${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)}`;
    add('location', location.altitude === undefined ? position : `${position} (${Math.round(location.altitude)} m)`);
  }
  add('place', metadata.place);
  add('date', metadata.date);
  add('camera', metadata.camera);
  add('lens', metadata.lens);
  add('serialNumber', metadata.serialNumber);
  add('owner', metadata.owner);
  add('title', metadata.title);
  add('artist', metadata.artist);
  add('album', metadata.album);
  add('description', metadata.description);
  add('comment', metadata.comment);
  add('copyright', metadata.copyright);
  add('software', metadata.software);
  if (metadata.coverArt) rows.push({ label: 'metadata.coverArt', valueKeys: ['metadata.embeddedPicture'] });
  if (metadata.other.length > 0) rows.push({ label: 'metadata.also', valueKeys: [...metadata.other] });
  return rows;
}
