// File classes, formats and size caps. Spec: docs/specs/files.md (Formats, Limits).
// Pure module: no Nuxt auto-imports. Types are detected on the server
// (server/utils/file-types.ts), never taken from the client.

import { DEFAULT_LOCALE } from '../i18n/locales';

export type FileClass = 'image' | 'pdf' | 'text' | 'video' | 'audio' | 'archive';

/** Size cap per class, checked on create (declared size) and once the bytes are in (real size). */
export const FILE_CLASSES: Record<FileClass, { maxBytes: number }> = {
  image: { maxBytes: 20 * 1024 * 1024 },
  pdf: { maxBytes: 200 * 1024 * 1024 },
  text: { maxBytes: 5 * 1024 * 1024 },
  video: { maxBytes: 500 * 1024 * 1024 },
  audio: { maxBytes: 100 * 1024 * 1024 },
  archive: { maxBytes: 500 * 1024 * 1024 },
};

/** The largest cap of any class: the most a create may declare. */
export const MAX_FILE_BYTES = Math.max(...Object.values(FILE_CLASSES).map((c) => c.maxBytes));

export interface AcceptedFileType {
  class: FileClass;
  /** Canonical MIME type, sent as `Content-Type`. */
  mime: string;
  /**
   * Canonical extension, without the dot: the download name ends with it.
   * For text, the file's own extension from `TEXT_EXTENSIONS` (`txt` in the table). Archives
   * may keep the file's own (`servedType()` in server/utils/file-types.ts).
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
  // Kept as uploaded; browsers don't all play them, so the transcoded MP4 is what the page plays (#77).
  { class: 'video', mime: 'video/quicktime', extension: 'mov' },
  { class: 'video', mime: 'video/x-matroska', extension: 'mkv' },
  { class: 'video', mime: 'video/x-msvideo', extension: 'avi' },
  { class: 'video', mime: 'video/3gpp', extension: '3gp' },
  { class: 'audio', mime: 'audio/mpeg', extension: 'mp3' },
  { class: 'audio', mime: 'audio/mp4', extension: 'm4a' },
  { class: 'audio', mime: 'audio/ogg', extension: 'ogg' },
  { class: 'audio', mime: 'audio/wav', extension: 'wav' },
  { class: 'audio', mime: 'audio/flac', extension: 'flac' },
  { class: 'archive', mime: 'application/zip', extension: 'zip' },
  { class: 'archive', mime: 'application/gzip', extension: 'gz' },
  { class: 'archive', mime: 'application/x-bzip2', extension: 'bz2' },
  { class: 'archive', mime: 'application/x-xz', extension: 'xz' },
  { class: 'archive', mime: 'application/x-7z-compressed', extension: '7z' },
  { class: 'archive', mime: 'application/x-tar', extension: 'tar' },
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
  const extension = lastExtension(name);
  return TEXT_EXTENSIONS.find((allowed) => allowed === extension);
}

/** The extension of `name`, lowercased, after the last dot; undefined without one. A leading dot isn't an extension. */
export function lastExtension(name: string): string | undefined {
  const dot = name.lastIndexOf('.');
  if (dot <= 0 || dot === name.length - 1) return undefined;
  return name.slice(dot + 1).toLowerCase();
}

/**
 * Zips (and zip-based formats: docx, epub, …) keep their own extension, except these: refused
 * with 415. Magic bytes can't tell a docx from an apk, and the OS acts on the extension once
 * the file is downloaded, so a file is never served under a name the OS installs or runs.
 * HTML and script hosts are here too: a zip's stored entries keep their raw bytes, and lenient
 * parsers skip the binary around them, so a zip/HTML or zip/script polyglot can run when
 * opened. Matched on the last extension, case-insensitive. Renaming before upload gets around
 * it (accepted); reading the zip's own file names is #78. docs/decisions.md, 2026-12-06.
 */
export const EXECUTABLE_ZIP_EXTENSIONS = [
  // Apps and packages
  'apk',
  'aab',
  'xapk',
  'jar',
  'war',
  'ipa',
  'appx',
  'msix',
  'xpi',
  'crx',
  // Web pages and HTML applications
  'html',
  'htm',
  'xhtml',
  'shtml',
  'svg',
  'hta',
  'mht',
  'mhtml',
  // Executables, scripts and shortcuts
  'exe',
  'msi',
  'scr',
  'com',
  'bat',
  'cmd',
  'ps1',
  'vbs',
  'vbe',
  'js',
  'jse',
  'wsf',
  'wsh',
  'sh',
  'command',
  'desktop',
  'lnk',
  'pif',
  'cpl',
  'reg',
  'url',
] as const;

/** Whether a zip named `name` is refused: its last extension is on `EXECUTABLE_ZIP_EXTENSIONS`. */
export function isExecutableZipName(name: string): boolean {
  const extension = lastExtension(name);
  return extension !== undefined && (EXECUTABLE_ZIP_EXTENSIONS as readonly string[]).includes(extension);
}

/**
 * Markdown at most this size is rendered as a page on the content host; a larger one is served
 * as plain text, so a request's time stays bounded.
 */
export const MARKDOWN_RENDER_MAX_BYTES = 1024 * 1024;

/**
 * How much of a text file the view page shows (#102), escaped like a paste: the paste cap, so the page
 * stays light. The whole file is a click away (Raw).
 */
export const TEXT_PREVIEW_MAX_BYTES = 100 * 1024;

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

/** Other names browsers and systems give the archive formats (`File.type`). Only a client hint. */
const BROWSER_ARCHIVE_TYPES = [
  'application/x-zip-compressed',
  'application/x-zip',
  'application/x-gzip',
  'application/x-compressed-tar',
  'application/x-bzip',
  'application/x-bzip2-compressed-tar',
  'application/x-xz-compressed-tar',
  'application/x-gtar',
];

/** Archive extensions, for the file input's `accept` list: some systems give archives no type. */
const ARCHIVE_EXTENSIONS = ['zip', 'gz', 'tgz', 'bz2', 'tbz2', 'xz', 'txz', '7z', 'tar'];

/**
 * Zip-based formats the file input offers too (the server takes any zip not refused by name).
 * Only a hint: without them the picker greys out a `.docx`.
 */
const ZIP_DOCUMENT_EXTENSIONS = ['docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp', 'epub', 'kmz', '3mf', 'sketch'];

/** Other names browsers and systems give the audio formats (`File.type`). Only a client hint. */
const BROWSER_AUDIO_TYPES = ['audio/mp3', 'audio/x-m4a', 'audio/x-wav', 'audio/wave', 'audio/x-flac', 'audio/opus'];

/** Other names browsers and systems give the video formats (`File.type`). Only a client hint. */
const BROWSER_VIDEO_TYPES = ['video/avi', 'video/msvideo', 'video/3gpp2', 'video/x-m4v'];

/** Video extensions, for the file input's `accept` list: some systems give MKV and AVI no type. */
const VIDEO_EXTENSIONS = ['mp4', 'm4v', 'webm', 'mov', 'mkv', 'avi', '3gp', '3g2'];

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
  if (BROWSER_VIDEO_TYPES.includes(type)) return 'video';
  if (BROWSER_ARCHIVE_TYPES.includes(type)) return 'archive';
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
  "This file type isn't supported. Images: JPEG, PNG, GIF, WebP, AVIF. Documents: PDF. UTF-8 text: TXT, MD, CSV, TSV, JSON, LOG. Video: MP4, WebM, MOV, MKV, AVI, 3GP. Audio: MP3, M4A, Ogg (Vorbis, Opus), WAV, FLAC. Archives: ZIP, GZIP, BZIP2, XZ, 7Z, TAR.";

/** The 415 for a zip whose name ends in an extension on `EXECUTABLE_ZIP_EXTENSIONS`. The File tab shows it too. */
export const EXECUTABLE_ZIP_MESSAGE = `Zip files with these extensions aren't accepted, because they would download as apps, scripts or web pages: ${EXECUTABLE_ZIP_EXTENSIONS.map((extension) => `.${extension}`).join(', ')}.`;

/** The 415 for a video that ffprobe can't read (server/utils/video.ts). The File tab shows it too. */
export const UNREADABLE_VIDEO_MESSAGE = "This video couldn't be read.";

/** Format names of the stored video types, shown with each version on the view page. */
const VIDEO_FORMAT_LABELS: Record<string, string> = {
  'video/mp4': 'MP4',
  'video/webm': 'WebM',
  'video/quicktime': 'MOV',
  'video/x-matroska': 'MKV',
  'video/x-msvideo': 'AVI',
  'video/3gpp': '3GP',
};

/** The format name of a stored video type (`MOV`), or null for anything else: the page says "Video" in its language. */
export function videoFormatLabel(mime: string): string | null {
  return VIDEO_FORMAT_LABELS[mime] ?? null;
}

/** Every transcoded version is H.264 and AAC in MP4 (#77). */
export const TRANSCODED_VIDEO_LABEL = 'MP4 (H.264)';

/** The 415 for an audio file ffmpeg can't remux to strip its metadata (#96). */
export const UNREADABLE_AUDIO_MESSAGE = "This audio file couldn't be read.";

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
  ...VIDEO_EXTENSIONS.map((extension) => `.${extension}`),
  ...ARCHIVE_EXTENSIONS.map((extension) => `.${extension}`),
  ...ZIP_DOCUMENT_EXTENSIONS.map((extension) => `.${extension}`),
].join(',');

const UNITS = ['kilobyte', 'megabyte', 'gigabyte'] as const;

/** One decimal under 10, whole numbers from 10 up. */
const roundSize = (value: number) => (value < 10 ? Math.round(value * 10) / 10 : Math.round(value));

const unitFormats = new Map<string, Intl.NumberFormat>();

/** A cached `Intl.NumberFormat` for one unit: lists and upload progress format many sizes. */
function unitFormat(locale: string, unit: 'byte' | (typeof UNITS)[number]): Intl.NumberFormat {
  const cacheKey = `${locale} ${unit}`;
  let format = unitFormats.get(cacheKey);
  if (!format) {
    // Bytes spelled out: CLDR's short English form is "512 byte". The larger units are symbols.
    const unitDisplay = unit === 'byte' ? 'long' : 'short';
    format = new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay });
    unitFormats.set(cacheKey, format);
  }
  return format;
}

/**
 * Bytes in binary units (1 kB = 1024 bytes), in `locale`'s words and number format (docs/specs/i18n.md):
 * `512 bytes`, `1.5 kB`, `20 MB`; `1,5 ko` in French. The server's own texts (logs, emails, #106's
 * messages until then) keep the English default.
 */
export function formatBytes(bytes: number, locale: string = DEFAULT_LOCALE): string {
  if (bytes < 1024) return unitFormat(locale, 'byte').format(bytes);

  let value = bytes / 1024;
  let unit = 0;
  // Moves up on the rounded value, so 1023.99 kB shows as `1 MB`, never `1024 kB`.
  while (roundSize(value) >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit++;
  }

  return unitFormat(locale, UNITS[unit]!).format(roundSize(value));
}
