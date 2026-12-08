// AVIF detection, shared by the server's type detection and the File tab's Privacy check (#116),
// so both recognise the same files. Spec: docs/specs/files.md (Type detection). Pure module: no imports.

const ascii = (text: string) => Array.from(text, (c) => c.charCodeAt(0));

function startsWith(head: Uint8Array, bytes: number[], offset = 0): boolean {
  if (head.length < offset + bytes.length) return false;
  return bytes.every((byte, i) => head[offset + i] === byte);
}

function readUint32(head: Uint8Array, offset: number): number {
  return ((head[offset]! << 24) | (head[offset + 1]! << 16) | (head[offset + 2]! << 8) | head[offset + 3]!) >>> 0;
}

const FTYP = ascii('ftyp');
const AVIF_BRANDS = [ascii('avif'), ascii('avis')];

/**
 * AVIF: an `ftyp` box at offset 4 whose major brand (offset 8) or one of its
 * compatible brands (from offset 16, 4 bytes each, to the end of the box) is
 * `avif` or `avis`. Only the bytes in `head` are read.
 */
export function isAvif(head: Uint8Array): boolean {
  if (!startsWith(head, FTYP, 4)) return false;

  const boxSize = readUint32(head, 0);
  if (boxSize < 16) return false;
  if (AVIF_BRANDS.some((brand) => startsWith(head, brand, 8))) return true;

  const end = Math.min(boxSize, head.length);
  for (let offset = 16; offset + 4 <= end; offset += 4) {
    if (AVIF_BRANDS.some((brand) => startsWith(head, brand, offset))) return true;
  }
  return false;
}
