import {
  addOther,
  OTHER,
  readExactly,
  setText,
  startsWith,
  UnreadableError,
  utf8,
  view,
  type ByteSource,
  type MediaMetadata,
  type TextField,
} from './common';

// FLAC and Ogg (#96): Vorbis comments (`KEY=value`), in a FLAC metadata block or in an Ogg
// stream's second packet (Vorbis `\x03vorbis`, Opus `OpusTags`). Only the leading blocks or pages are read.

/** A larger comment block or packet (huge embedded art) isn't read: the page shows "none found". */
export const MAX_COMMENT_BYTES = 16 * 1024 * 1024;
const MAX_BLOCKS = 256;

const KEYS: Record<string, TextField> = {
  TITLE: 'title',
  ARTIST: 'artist',
  ALBUMARTIST: 'artist',
  PERFORMER: 'artist',
  ALBUM: 'album',
  DATE: 'date',
  YEAR: 'date',
  COMMENT: 'comment',
  DESCRIPTION: 'description',
  COPYRIGHT: 'copyright',
  ENCODER: 'software',
  ENCODED_BY: 'software',
  LOCATION: 'place',
  AUTHOR: 'owner',
};

/**
 * A Vorbis comment structure: vendor string, count, then `KEY=value` strings. The vendor is
 * the encoding library, which every file must name: it isn't shown.
 */
export function readVorbisComment(bytes: Uint8Array, metadata: MediaMetadata): void {
  const data = view(bytes);
  if (bytes.length < 8) throw new UnreadableError('comment: truncated');
  let pos = 4 + data.getUint32(0, true);
  if (pos + 4 > bytes.length) throw new UnreadableError('comment: truncated');
  const count = data.getUint32(pos, true);
  pos += 4;
  for (let i = 0; i < count; i++) {
    if (pos + 4 > bytes.length) throw new UnreadableError('comment: truncated');
    const length = data.getUint32(pos, true);
    pos += 4;
    if (pos + length > bytes.length) throw new UnreadableError('comment: truncated');
    const entry = bytes.subarray(pos, pos + length);
    pos += length;
    const equals = entry.indexOf(0x3d);
    if (equals < 1) continue;
    const key = utf8(entry.subarray(0, equals)).toUpperCase();
    if (key === 'METADATA_BLOCK_PICTURE' || key === 'COVERART') {
      metadata.coverArt = true;
      continue;
    }
    const field = KEYS[key];
    if (field) setText(metadata, field, utf8(entry.subarray(equals + 1)));
    else addOther(metadata, OTHER.tags);
  }
}

// --- FLAC -------------------------------------------------------------------------

const VORBIS_COMMENT = 4;
const PICTURE = 6;
const APPLICATION = 2;

export async function readFlac(source: ByteSource, metadata: MediaMetadata): Promise<void> {
  let pos = 4; // after `fLaC`
  for (let i = 0; i < MAX_BLOCKS; i++) {
    const header = await readExactly(source, pos, 4);
    const last = (header[0]! & 0x80) !== 0;
    const type = header[0]! & 0x7f;
    const length = (header[1]! << 16) | (header[2]! << 8) | header[3]!;
    pos += 4;
    if (type === VORBIS_COMMENT) {
      if (length > MAX_COMMENT_BYTES) throw new UnreadableError('FLAC: comment too large');
      readVorbisComment(await readExactly(source, pos, length), metadata);
    } else if (type === PICTURE) metadata.coverArt = true;
    else if (type === APPLICATION) addOther(metadata, OTHER.metadata);
    pos += length;
    if (last) return;
  }
}

// --- Ogg --------------------------------------------------------------------------

/** Pages read before giving up on finding the comment packet. */
const MAX_PAGES = 1024;

/**
 * Reassembles the first logical stream's packets page by page until its second packet
 * (the comment header) is complete, then reads it.
 */
export async function readOgg(source: ByteSource, metadata: MediaMetadata): Promise<void> {
  let pos = 0;
  let serial: number | null = null;
  const packets: Uint8Array[][] = [[]];
  let collected = 0;

  for (let page = 0; page < MAX_PAGES && pos + 27 <= source.size; page++) {
    const header = await readExactly(source, pos, 27);
    if (!startsWith(header, 'OggS')) throw new UnreadableError('Ogg: lost sync');
    const segments = header[26]!;
    const table = await readExactly(source, pos + 27, segments);
    const bodyLength = table.reduce((n, s) => n + s, 0);
    const pageSerial = view(header).getUint32(14, true);
    const bodyStart = pos + 27 + segments;
    pos = bodyStart + bodyLength;
    serial ??= pageSerial;
    if (pageSerial !== serial) continue; // another stream, interleaved

    collected += bodyLength;
    if (collected > MAX_COMMENT_BYTES) throw new UnreadableError('Ogg: comment too large');
    const body = await readExactly(source, bodyStart, bodyLength);
    let offset = 0;
    for (const size of table) {
      packets.at(-1)!.push(body.subarray(offset, offset + size));
      offset += size;
      if (size < 255) {
        if (packets.length === 2) {
          readCommentPacket(join(packets[1]!), metadata);
          return;
        }
        packets.push([]);
      }
    }
  }
  throw new UnreadableError('Ogg: no comment header');
}

function join(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function readCommentPacket(packet: Uint8Array, metadata: MediaMetadata): void {
  if (startsWith(packet, '\x03vorbis')) readVorbisComment(packet.subarray(7), metadata);
  else if (startsWith(packet, 'OpusTags')) readVorbisComment(packet.subarray(8), metadata);
  else throw new UnreadableError('Ogg: no comment header');
}
