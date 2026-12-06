// File classes, formats and size caps. Spec: docs/specs/files.md (Formats, Limits).
// Pure module: no Nuxt auto-imports. Types are detected on the server
// (server/utils/file-types.ts), never taken from the client.

export type FileClass = 'image';

/** Size cap per class, checked on create (declared size) and once the bytes are in (real size). */
export const FILE_CLASSES: Record<FileClass, { maxBytes: number }> = {
  image: { maxBytes: 20 * 1024 * 1024 },
};

/** The largest cap of any class: the most a create may declare. */
export const MAX_FILE_BYTES = Math.max(...Object.values(FILE_CLASSES).map((c) => c.maxBytes));

export interface AcceptedFileType {
  class: FileClass;
  /** Canonical MIME type, sent as `Content-Type`. */
  mime: string;
  /** Canonical extension, without the dot: the download name ends with it. */
  extension: string;
}

/** Every accepted format. SVG is never accepted: it can carry scripts. */
export const ACCEPTED_FILE_TYPES: readonly AcceptedFileType[] = [
  { class: 'image', mime: 'image/jpeg', extension: 'jpg' },
  { class: 'image', mime: 'image/png', extension: 'png' },
  { class: 'image', mime: 'image/gif', extension: 'gif' },
  { class: 'image', mime: 'image/webp', extension: 'webp' },
  { class: 'image', mime: 'image/avif', extension: 'avif' },
];

/** The accepted type for a stored `mime_type`, or undefined. */
export function acceptedFileType(mime: string): AcceptedFileType | undefined {
  return ACCEPTED_FILE_TYPES.find((type) => type.mime === mime);
}

/** The class of an accepted MIME type, or undefined for anything else. */
export function classForMime(mime: string): FileClass | undefined {
  return acceptedFileType(mime.toLowerCase())?.class;
}

/**
 * The size cap for a MIME type: its class's cap, or the largest cap for an unknown type.
 * The form checks the browser's `file.type` with it before sending; the server decides from the bytes.
 */
export function capFor(mime: string): number {
  const fileClass = classForMime(mime);
  return fileClass ? FILE_CLASSES[fileClass].maxBytes : MAX_FILE_BYTES;
}

/** The 415 for an image whose structure the metadata stripper can't walk (server/utils/image-metadata.ts). */
export const UNREADABLE_IMAGE_MESSAGE = "This image couldn't be read.";

/** For a file input's `accept` attribute. Only a hint: the server checks the bytes. */
export const FILE_ACCEPT = ACCEPTED_FILE_TYPES.map((type) => type.mime).join(',');

const UNITS = ['KB', 'MB', 'GB'];

/** One decimal under 10, whole numbers from 10 up. */
const roundSize = (value: number) => (value < 10 ? Math.round(value * 10) / 10 : Math.round(value));

/** Bytes in binary units with the app's labels (1 KB = 1024 bytes): `512 B`, `1.5 KB`, `20 MB`. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;

  let value = bytes / 1024;
  let unit = 0;
  // Moves up on the rounded value, so 1023.99 KB shows as `1 MB`, never `1024 KB`.
  while (roundSize(value) >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit++;
  }

  return `${roundSize(value)} ${UNITS[unit]}`;
}
