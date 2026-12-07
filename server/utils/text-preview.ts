import { open } from 'node:fs/promises';
import type { TextPreview } from '../../shared/types/items';
import { TEXT_PREVIEW_MAX_BYTES } from '../../shared/utils/files';

// The start of a text file, shown escaped on the view page (#102). Rules: docs/specs/files.md (Viewing).
// No Nitro auto-imports, so unit tests can import this module: the caller passes the upload's path.

/**
 * The text of the first `max` bytes of `bytes`, never cutting a character: a sequence the cut splits is
 * dropped (`TextDecoder`'s stream mode holds it back). A leading BOM is dropped. `truncated` when
 * `bytes` holds more than `max`. Text files were checked as UTF-8 at upload.
 */
export function utf8Prefix(bytes: Uint8Array, max = TEXT_PREVIEW_MAX_BYTES): TextPreview {
  const truncated = bytes.length > max;
  const text = new TextDecoder('utf-8').decode(truncated ? bytes.subarray(0, max) : bytes, { stream: truncated });
  return { text, truncated };
}

/**
 * The preview of an uploaded text file at `path` (`uploadPath(key)`), read from disk: one byte past the
 * cap tells whether it's longer.
 */
export async function readTextPreview(path: string, max = TEXT_PREVIEW_MAX_BYTES): Promise<TextPreview | null> {
  let file;
  try {
    file = await open(path, 'r');
  } catch (error) {
    // The bytes are gone: the page shows the file card, and the content host answers 410.
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
  try {
    const buffer = Buffer.alloc(max + 1);
    const { bytesRead } = await file.read(buffer, 0, max + 1, 0);
    return utf8Prefix(buffer.subarray(0, bytesRead), max);
  } finally {
    await file.close();
  }
}
