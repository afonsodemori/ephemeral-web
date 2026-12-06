// HTTP Range requests (RFC 9110, section 14) for the user-content host.
// Rules: docs/specs/files.md (Range requests). Pure: no Nitro auto-imports, so unit tests can import it.

/** An inclusive byte range, both ends within the file. */
export interface ByteRange {
  start: number;
  end: number;
}

/**
 * One byte range: `a-b`, `a-` or `-n`, with optional whitespace around the `=` and the dash.
 * "bytes" is case-insensitive (RFC 9110, 14.1).
 */
const SINGLE_RANGE = /^\s*bytes\s*=\s*(\d*)\s*-\s*(\d*)\s*$/i;

/**
 * The single byte range a `Range` header asks for in a file of `size` bytes:
 *
 * - `{ start, end }` to answer 206. An end past the file is clamped to its last byte, and a
 *   suffix (`-n`) longer than the file is the whole file.
 * - `'unsatisfiable'` to answer 416: the start is at or past the end of the file, or a suffix
 *   asks for 0 bytes.
 * - `null` to ignore the header and send the whole file (200), as RFC 9110 allows: no header,
 *   another unit, several ranges, a start after the end, or any other syntax.
 */
export function parseRange(header: string | undefined, size: number): ByteRange | 'unsatisfiable' | null {
  const match = header?.match(SINGLE_RANGE);
  if (!match) return null;
  const [, first = '', last = ''] = match;

  if (first === '') {
    // `-n`: the last n bytes.
    if (last === '') return null;
    const length = Number(last);
    if (length === 0 || size === 0) return 'unsatisfiable';
    return { start: Math.max(0, size - length), end: size - 1 };
  }

  const start = Number(first);
  const end = last === '' ? size - 1 : Number(last);
  if (last !== '' && start > end) return null;
  if (start >= size) return 'unsatisfiable';
  return { start, end: Math.min(end, size - 1) };
}

/**
 * Whether a `Range` may be honored given its request's `If-Range` (RFC 9110, 13.1.5): always
 * without one, else only when it's exactly the file's `Last-Modified`. The content host sends
 * no ETag, so an entity tag never matches and the client gets the whole, current file.
 */
export function ifRangeMatches(ifRange: string | undefined, lastModified: string): boolean {
  return ifRange === undefined || ifRange.trim() === lastModified;
}
