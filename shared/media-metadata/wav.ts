import {
  addOther,
  fourCC,
  latin1,
  OTHER,
  readExactly,
  setText,
  UnreadableError,
  view,
  type ByteSource,
  type MediaMetadata,
  type TextField,
} from './common';
import { readId3v2Tag } from './id3';

// WAV (#96): RIFF chunks. Only their headers are read, then the `LIST`/`INFO`, `bext` and `id3 ` chunks.

const MAX_CHUNKS = 1024;
const MAX_CHUNK_BYTES = 16 * 1024 * 1024;

const INFO: Record<string, TextField> = {
  INAM: 'title',
  IART: 'artist',
  IPRD: 'album',
  ICRD: 'date',
  ICMT: 'comment',
  ISBJ: 'description',
  ICOP: 'copyright',
  ISFT: 'software',
  IENG: 'owner',
};

export async function readWav(source: ByteSource, metadata: MediaMetadata): Promise<void> {
  const riff = await readExactly(source, 0, 12);
  const end = Math.min(source.size, 8 + view(riff).getUint32(4, true));
  let pos = 12;

  for (let i = 0; i < MAX_CHUNKS && pos + 8 <= end; i++) {
    const header = await readExactly(source, pos, 12 <= end - pos ? 12 : 8);
    const id = fourCC(header);
    const size = view(header).getUint32(4, true);
    const start = pos + 8;
    if (start + size > end) throw new UnreadableError('WAV: bad chunk size');
    pos = start + size + (size % 2);

    if (id === 'LIST' && fourCC(header, 8) === 'INFO') {
      readInfo(await readChunk(source, start, size), metadata);
    } else if (id === 'LIST') {
      addOther(metadata, OTHER.tags); // `adtl`: labels and notes
    } else if (id === 'bext') readBext(await readChunk(source, start, size), metadata);
    else if (id === 'id3 ' || id === 'ID3 ') readId3v2Tag(await readChunk(source, start, size), metadata);
    else if (id === '_PMX') addOther(metadata, OTHER.xmp);
    else if (id === 'iXML' || id === 'axml') addOther(metadata, OTHER.metadata);
  }
}

function readChunk(source: ByteSource, start: number, size: number): Promise<Uint8Array> {
  if (size > MAX_CHUNK_BYTES) throw new UnreadableError('WAV: chunk too large');
  return readExactly(source, start, size);
}

/** `LIST` `INFO`: sub-chunks of NUL-terminated text. */
function readInfo(list: Uint8Array, metadata: MediaMetadata): void {
  const data = view(list);
  let pos = 4; // after `INFO`
  while (pos + 8 <= list.length) {
    const id = fourCC(list, pos);
    const size = data.getUint32(pos + 4, true);
    const text = list.subarray(pos + 8, Math.min(list.length, pos + 8 + size));
    const field = INFO[id];
    if (field) setText(metadata, field, latin1(text));
    else addOther(metadata, OTHER.tags);
    pos += 8 + size + (size % 2);
  }
}

/** Broadcast WAV: description (256), originator (32), its reference (32), date (10), time (8)… */
function readBext(chunk: Uint8Array, metadata: MediaMetadata): void {
  const text = (from: number, length: number) => latin1(chunk.subarray(from, from + length)).replace(/\0.*$/s, '');
  setText(metadata, 'description', text(0, 256));
  setText(metadata, 'owner', text(256, 32));
  const date = `${text(320, 10)} ${text(330, 8)}`.trim();
  setText(metadata, 'date', date);
  addOther(metadata, OTHER.metadata);
}
