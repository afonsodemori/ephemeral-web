import {
  addOther,
  latin1,
  OTHER,
  readExactly,
  setText,
  startsWith,
  UnreadableError,
  utf16,
  utf16be,
  utf8,
  type ByteSource,
  type MediaMetadata,
  type TextField,
} from './common';

// MP3 (#96): an ID3v2 tag at the start, an ID3v1 tag in the last 128 bytes, an APEv2 tag near the end.
// Only those ranges are read.

/** A larger tag (huge cover art) isn't read: the page shows "none found". */
export const MAX_TAG_BYTES = 16 * 1024 * 1024;

/** Frames shown, by ID (v2.3/v2.4, then v2.2), and the field each fills. */
const TEXT_FRAMES: Record<string, TextField> = {
  TIT2: 'title',
  TT2: 'title',
  TPE1: 'artist',
  TP1: 'artist',
  TPE2: 'artist',
  TP2: 'artist',
  TALB: 'album',
  TAL: 'album',
  TDRC: 'date',
  TYER: 'date',
  TYE: 'date',
  TDOR: 'date',
  TDRL: 'date',
  TCOP: 'copyright',
  TCR: 'copyright',
  TSSE: 'software',
  TSS: 'software',
  TENC: 'software',
  TEN: 'software',
  TOWN: 'owner',
};

const synchsafe = (b: Uint8Array, at: number) =>
  ((b[at]! & 0x7f) << 21) | ((b[at + 1]! & 0x7f) << 14) | ((b[at + 2]! & 0x7f) << 7) | (b[at + 3]! & 0x7f);

/** Undoes unsynchronisation: `FF 00` back to `FF`. */
function resync(bytes: Uint8Array): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < bytes.length; i++) {
    out.push(bytes[i]!);
    if (bytes[i] === 0xff && bytes[i + 1] === 0x00) i++;
  }
  return Uint8Array.from(out);
}

/** An ID3 text value by its encoding byte: Latin-1, UTF-16 with BOM, UTF-16BE, UTF-8. NULs separate values. */
function decodeText(encoding: number, bytes: Uint8Array): string {
  const text =
    encoding === 1 ? utf16(bytes) : encoding === 2 ? utf16be(bytes) : encoding === 3 ? utf8(bytes) : latin1(bytes);
  return text
    .split('\0')
    .map((part) => part.trim())
    .filter(Boolean)
    .join(', ');
}

/** The end of a NUL-terminated string from `at` in `encoding` (two NULs, aligned, for UTF-16). */
function terminator(encoding: number, bytes: Uint8Array, at: number): number {
  if (encoding === 1 || encoding === 2) {
    for (let i = at; i + 1 < bytes.length; i += 2) if (bytes[i] === 0 && bytes[i + 1] === 0) return i;
    return bytes.length;
  }
  const i = bytes.indexOf(0, at);
  return i < 0 ? bytes.length : i;
}

/** Reads an ID3v2 tag from the start of `bytes` (an MP3, or a WAV's `id3 ` chunk). */
export function readId3v2Tag(tag: Uint8Array, metadata: MediaMetadata): void {
  if (!startsWith(tag, 'ID3') || tag.length < 10) throw new UnreadableError('ID3: no header');
  const version = tag[3]!;
  if (version < 2 || version > 4) throw new UnreadableError('ID3: unknown version');
  const flags = tag[5]!;
  const size = synchsafe(tag, 6);
  let body = tag.subarray(10, Math.min(tag.length, 10 + size));
  if (flags & 0x80 && version < 4) body = resync(body);

  let pos = 0;
  if (flags & 0x40) {
    // Extended header: v2.3's size excludes its own 4 bytes, v2.4's (synchsafe) includes them.
    if (body.length < 4) return;
    pos = version === 3 ? 4 + new DataView(body.buffer, body.byteOffset).getUint32(0) : synchsafe(body, 0);
  }

  const idLength = version === 2 ? 3 : 4;
  const headerLength = version === 2 ? 6 : 10;
  while (pos + headerLength <= body.length) {
    if (body[pos] === 0) break; // padding
    const id = latin1(body.subarray(pos, pos + idLength));
    if (!/^[A-Z0-9]+$/.test(id)) break;
    let frameSize: number;
    if (version === 2) frameSize = (body[pos + 3]! << 16) | (body[pos + 4]! << 8) | body[pos + 5]!;
    else if (version === 3) frameSize = new DataView(body.buffer, body.byteOffset + pos + 4, 4).getUint32(0);
    else frameSize = synchsafe(body, pos + 4);
    const start = pos + headerLength;
    if (frameSize <= 0 || start + frameSize > body.length) break;
    let frame = body.subarray(start, start + frameSize);
    // v2.4 per-frame unsynchronisation; compressed or encrypted frames aren't decoded.
    const formatFlags = version === 2 ? 0 : body[pos + 9]!;
    if (version === 4 && formatFlags & 0x02) frame = resync(frame);
    const opaque = version === 3 ? formatFlags & 0xc0 : version === 4 ? formatFlags & 0x0c : 0;
    readFrame(id, opaque ? null : frame, metadata);
    pos = start + frameSize;
  }
}

function readFrame(id: string, frame: Uint8Array | null, metadata: MediaMetadata): void {
  if (id === 'APIC' || id === 'PIC') {
    metadata.coverArt = true;
    return;
  }
  const field = TEXT_FRAMES[id];
  if (field && frame && frame.length > 1) {
    setText(metadata, field, decodeText(frame[0]!, frame.subarray(1)));
    return;
  }
  if ((id === 'COMM' || id === 'COM') && frame && frame.length > 4) {
    // Encoding, language (3 bytes), a short description, then the text.
    const encoding = frame[0]!;
    const end = terminator(encoding, frame, 4);
    const textStart = end + (encoding === 1 || encoding === 2 ? 2 : 1);
    setText(metadata, 'comment', decodeText(encoding, frame.subarray(textStart)));
    return;
  }
  addOther(metadata, OTHER.tags);
}

export async function readMp3(source: ByteSource, metadata: MediaMetadata): Promise<void> {
  const head = await source.read(0, 10);
  if (startsWith(head, 'ID3') && head.length === 10) {
    const size = synchsafe(head, 6) + 10;
    if (size > MAX_TAG_BYTES) throw new UnreadableError('ID3: tag too large');
    readId3v2Tag(await readExactly(source, 0, Math.min(size, source.size)), metadata);
  }

  if (source.size >= 128) {
    const tail = await readExactly(source, source.size - 128, 128);
    if (startsWith(tail, 'TAG')) readId3v1(tail, metadata);
    const before = source.size >= 160 ? await readExactly(source, source.size - 160, 32) : null;
    const apeAtEnd = await readExactly(source, source.size - 32, 32);
    if (startsWith(apeAtEnd, 'APETAGEX') || (before && startsWith(before, 'APETAGEX'))) addOther(metadata, OTHER.tags);
  }
}

/** ID3v1: `TAG`, title, artist, album (30 bytes each), year (4), comment (30), genre. */
function readId3v1(tag: Uint8Array, metadata: MediaMetadata): void {
  const field = (from: number, length: number) => latin1(tag.subarray(from, from + length)).replace(/\0.*$/s, '');
  const values: [TextField, string][] = [
    ['title', field(3, 30)],
    ['artist', field(33, 30)],
    ['album', field(63, 30)],
    ['date', field(93, 4)],
    ['comment', field(97, 30)],
  ];
  const before = JSON.stringify(metadata);
  for (const [name, value] of values) setText(metadata, name, value);
  // A tag with only a genre (or values already shown from ID3v2) still goes with the strip.
  if (JSON.stringify(metadata) === before) addOther(metadata, OTHER.tags);
}
