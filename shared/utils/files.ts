// File classes, formats and size caps. Spec: docs/specs/files.md (Formats, Limits).
// Pure module: no Nuxt auto-imports. Types are detected on the server
// (server/utils/file-types.ts), never taken from the client.

export type FileClass = 'image' | 'pdf' | 'text' | 'video' | 'audio';

/** Size cap per class, checked on create (declared size) and once the bytes are in (real size). */
export const FILE_CLASSES: Record<FileClass, { maxBytes: number }> = {
  image: { maxBytes: 20 * 1024 * 1024 },
  pdf: { maxBytes: 50 * 1024 * 1024 },
  text: { maxBytes: 5 * 1024 * 1024 },
  video: { maxBytes: 100 * 1024 * 1024 },
  audio: { maxBytes: 100 * 1024 * 1024 },
};

/** The largest cap of any class: the most a create may declare. */
export const MAX_FILE_BYTES = Math.max(...Object.values(FILE_CLASSES).map((c) => c.maxBytes));

export interface AcceptedFileType {
  class: FileClass;
  /** Canonical MIME type, sent as `Content-Type`. */
  mime: string;
  /**
   * Canonical extension, without the dot: the download name ends with it.
   * For text, the file's own extension from `TEXT_EXTENSIONS` (`txt` in the table).
   */
  extension: string;
}

/**
 * Every accepted format. SVG is never accepted: it can carry scripts.
 * Text is stored as `text/plain` and served as `text/plain; charset=utf-8`.
 */
export const ACCEPTED_FILE_TYPES: readonly AcceptedFileType[] = [
  { class: 'image', mime: 'image/jpeg', extension: 'jpg' },
  { class: 'image', mime: 'image/png', extension: 'png' },
  { class: 'image', mime: 'image/gif', extension: 'gif' },
  { class: 'image', mime: 'image/webp', extension: 'webp' },
  { class: 'image', mime: 'image/avif', extension: 'avif' },
  { class: 'pdf', mime: 'application/pdf', extension: 'pdf' },
  { class: 'text', mime: 'text/plain', extension: 'txt' },
  { class: 'video', mime: 'video/mp4', extension: 'mp4' },
  { class: 'video', mime: 'video/webm', extension: 'webm' },
  { class: 'audio', mime: 'audio/mpeg', extension: 'mp3' },
  { class: 'audio', mime: 'audio/mp4', extension: 'm4a' },
  { class: 'audio', mime: 'audio/ogg', extension: 'ogg' },
  { class: 'audio', mime: 'audio/wav', extension: 'wav' },
  { class: 'audio', mime: 'audio/flac', extension: 'flac' },
];

/**
 * Text has no magic bytes: a file is text only with one of these extensions (closed list).
 * `.html`, `.svg`, `.xml` and `.js` are never text, even as valid UTF-8.
 */
export const TEXT_EXTENSIONS = ['txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'log'] as const;

export type TextExtension = (typeof TEXT_EXTENSIONS)[number];

/**
 * The extension of `name` (lowercased, after the last dot) if it's on the text list.
 * A leading dot isn't an extension: `.txt` alone has none.
 */
export function textExtension(name: string): TextExtension | undefined {
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return undefined;
  const extension = name.slice(dot + 1).toLowerCase();
  return TEXT_EXTENSIONS.find((allowed) => allowed === extension);
}

/**
 * Markdown at most this size is rendered as a page on the content host; a larger one is served
 * as plain text, so a request's time stays bounded.
 */
export const MARKDOWN_RENDER_MAX_BYTES = 1024 * 1024;

/** Text extensions the content host renders as Markdown. */
const MARKDOWN_EXTENSIONS: readonly TextExtension[] = ['md', 'markdown'];

/**
 * Whether the content host renders this file as a Markdown page (without `?raw` or `?download`):
 * a text file (stored as `text/plain`) named `.md` or `.markdown`, at most `MARKDOWN_RENDER_MAX_BYTES`.
 */
export function rendersAsMarkdown(mime: string, name: string, size: number): boolean {
  const extension = textExtension(name);
  return (
    mime === 'text/plain' &&
    extension !== undefined &&
    MARKDOWN_EXTENSIONS.includes(extension) &&
    size <= MARKDOWN_RENDER_MAX_BYTES
  );
}

/** Types browsers give text files (`File.type`). Only a client hint: stored types are canonical. */
const BROWSER_TEXT_TYPES = ['text/markdown', 'text/csv', 'text/tab-separated-values', 'application/json'];

/** Other names browsers and systems give the audio formats (`File.type`). Only a client hint. */
const BROWSER_AUDIO_TYPES = ['audio/mp3', 'audio/x-m4a', 'audio/x-wav', 'audio/wave', 'audio/x-flac', 'audio/opus'];

/** Audio extensions, for the file input's `accept` list: some systems give audio files no type. */
const AUDIO_EXTENSIONS = ['mp3', 'm4a', 'ogg', 'oga', 'opus', 'wav', 'flac'];

/** The accepted type for a stored `mime_type`, or undefined. */
export function acceptedFileType(mime: string): AcceptedFileType | undefined {
  return ACCEPTED_FILE_TYPES.find((type) => type.mime === mime);
}

/** The class of an accepted MIME type, or undefined for anything else. */
export function classForMime(mime: string): FileClass | undefined {
  const type = mime.toLowerCase();
  if (BROWSER_TEXT_TYPES.includes(type)) return 'text';
  if (BROWSER_AUDIO_TYPES.includes(type)) return 'audio';
  return acceptedFileType(type)?.class;
}

/**
 * The likely class of a file the browser picked: from its MIME type, else `text` by its extension.
 * Only a hint for the form: the server decides from the bytes.
 */
export function fileClassFor(mime: string, name: string): FileClass | undefined {
  return classForMime(mime) ?? (textExtension(name) ? 'text' : undefined);
}

/**
 * The size cap for a picked file: its likely class's cap, or the largest cap when unknown.
 * The form checks the browser's `file.type` and name with it before sending; the server decides from the bytes.
 */
export function capFor(mime: string, name = ''): number {
  const fileClass = fileClassFor(mime, name);
  return fileClass ? FILE_CLASSES[fileClass].maxBytes : MAX_FILE_BYTES;
}

/** The 415 for a file whose type isn't accepted. The File tab shows it too. */
export const UNSUPPORTED_FILE_MESSAGE =
  "This file type isn't supported. Images: JPEG, PNG, GIF, WebP, AVIF. Documents: PDF. UTF-8 text: TXT, MD, CSV, TSV, JSON, LOG. Video: MP4, WebM. Audio: MP3, M4A, Ogg (Vorbis, Opus), WAV, FLAC.";

/** The 415 for a video format browsers don't all play (MOV, Matroska, AVI, 3GP): converting them is #77. */
export const UNSUPPORTED_VIDEO_MESSAGE = "This video format isn't supported yet. Upload an MP4 or WebM.";

/** The 415 for an image whose structure the metadata stripper can't walk (server/utils/image-metadata.ts). */
export const UNREADABLE_IMAGE_MESSAGE = "This image couldn't be read.";

/** For a file input's `accept` attribute. Only a hint: the server checks the bytes. */
export const FILE_ACCEPT = [
  ...ACCEPTED_FILE_TYPES.map((type) => type.mime),
  'text/markdown',
  'text/csv',
  'application/json',
  'audio/x-m4a',
  ...TEXT_EXTENSIONS.map((extension) => `.${extension}`),
  ...AUDIO_EXTENSIONS.map((extension) => `.${extension}`),
].join(',');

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
