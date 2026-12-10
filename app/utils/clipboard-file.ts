// Pasting a file into the File tab (#124, docs/specs/files.md, Goal). Pure, so it's unit-tested.

/** What the helper reads from a paste's `clipboardData`. */
export type ClipboardData = Pick<DataTransfer, 'files' | 'types'>;

export interface PastedFileOptions {
  /** The paste landed in a text input, a textarea or an editable element. */
  intoTextField: boolean;
  /** When the paste happened, for a pasted image's name. */
  now: Date;
  /** The translated name of a pasted image, without its extension, around the stamp. */
  imageName: (stamp: string) => string;
}

/** The name browsers give an image from the clipboard (a screenshot, "Copy image"). */
const GENERIC_IMAGE_NAME = /^image\.[a-z0-9]+$/i;

const IMAGE_EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/avif': 'avif',
};

/**
 * `YYYY-MM-DD HH.MM.SS` in local time, the same in every language: a locale date can hold `/`,
 * which `sanitizeFileName()` cuts at, and `:` isn't allowed in Windows file names.
 */
export function pasteStamp(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  return `${date} ${pad(now.getHours())}.${pad(now.getMinutes())}.${pad(now.getSeconds())}`;
}

/**
 * The file a paste brings, or null to let the browser paste as usual: no file, or text pasted
 * into a text field (Excel cells bring an image along with their text). Only the first file is
 * used. An image with the clipboard's generic name gets a dated one.
 */
export function pastedFile(data: ClipboardData | null, options: PastedFileOptions): File | null {
  const file = data?.files[0];
  if (!file) return null;
  if (options.intoTextField && Array.from(data.types).includes('text/plain')) return null;
  if (!file.type.startsWith('image/') || (file.name !== '' && !GENERIC_IMAGE_NAME.test(file.name))) return file;

  const extension = IMAGE_EXTENSIONS[file.type] ?? (/\.([a-z0-9]+)$/i.exec(file.name)?.[1] || 'png');
  const name = `${options.imageName(pasteStamp(options.now))}.${extension}`;
  return new File([file], name, { type: file.type, lastModified: file.lastModified });
}
