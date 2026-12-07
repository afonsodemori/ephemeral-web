import { open } from 'node:fs/promises';
import type { H3Event } from 'h3';
import { eq } from 'drizzle-orm';
import { acceptedFileType, rendersAsMarkdown, type AcceptedFileType } from '../../shared/utils/files';
import { items, type Item } from '../db/schema';
import { deriveContentKey, verifyContentSignature } from './content-signing';
import { contentDisposition, downloadName, servedType } from './file-types';
import { ifRangeMatches, parseRange } from './http-range';
import { renderMarkdownPage } from './markdown-page';

// User-content host `GET`/`HEAD /<key>`: files, and pastes (#102). Rules: docs/specs/files.md (User-content host).

/**
 * Every file, every class: sandboxed, no subresources, and never framed. Not even the app
 * frames user content: PDFs and text are opened directly (docs/decisions.md, 2026-12-06).
 */
export const CONTENT_SECURITY_POLICY = "sandbox; default-src 'none'; frame-ancestors 'none'";

/**
 * Video and audio: no subresources but `media-src 'self'`, never framed, and no `sandbox`. Opened
 * directly, the file becomes a media document that inherits this header. Its player fetches its own
 * URL again (Range requests to seek, or to reach an MP4's `moov` box at the end), which needs
 * `media-src 'self'`. Safari builds that document's player with a script of its own, which `sandbox`
 * blocks, so the file wouldn't play there. The browser makes the document itself (`nosniff`, a
 * `video/*` or `audio/*` type), and `default-src 'none'` still blocks every page script
 * (docs/decisions.md, 2026-12-07).
 */
export const MEDIA_CONTENT_SECURITY_POLICY = "default-src 'none'; media-src 'self'; frame-ancestors 'none'";

/**
 * A rendered Markdown page: still no scripts and no subresources, but its inline `<style>` applies
 * and its `target="_blank"` links open (`allow-popups`) as normal pages (`-to-escape-sandbox`).
 * Never framed, like every file (docs/decisions.md, 2026-12-06).
 */
export const MARKDOWN_CONTENT_SECURITY_POLICY =
  "sandbox allow-popups allow-popups-to-escape-sandbox; default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'";

/** Headers every served file shares, rendered or not. */
const SHARED_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'private, max-age=300',
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'cross-origin',
} as const;

/** A protected file is never cached: its signed URL is a bearer token that runs out. */
const PROTECTED_HEADERS = { ...SHARED_HEADERS, 'Cache-Control': 'private, no-store' } as const;

const PLAIN_STATUS_TEXT = {
  403: "This link has expired or is invalid. Open the item's page again.\n",
  404: 'Not Found\n',
  410: 'Gone\n',
  416: 'Range Not Satisfiable\n',
} as const;

/** Nuxt's own minimum for `appSecret` (`deriveSecret()`, which seals the session). */
const APP_SECRET_MIN_LENGTH = 32;
let contentKey: Buffer | undefined;

/**
 * The key that signs protected files' content URLs, derived once per process from `appSecret`
 * (`NUXT_APP_SECRET`), read the way Nuxt's `deriveSecret()` reads it for the session.
 */
export function contentSigningKey(): Buffer {
  if (contentKey) return contentKey;
  const secret: unknown = useRuntimeConfig().appSecret;
  if (typeof secret !== 'string' || secret.length < APP_SECRET_MIN_LENGTH) {
    throw createError({ status: 500, message: '`appSecret` is not set.' });
  }
  return (contentKey = deriveContentKey(secret));
}

/**
 * Plain-text status for the content host. Never createError: Nuxt's error page (the app
 * shell) must not render here, nor the short host's branded page.
 */
export function sendPlainStatus(event: H3Event, status: keyof typeof PLAIN_STATUS_TEXT): string {
  setResponseStatus(event, status);
  setResponseHeaders(event, {
    'Content-Type': 'text/plain; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
  });
  return PLAIN_STATUS_TEXT[status];
}

/** What a request to `/<key>` serves: the original, or one of a video's derived files (#77). */
interface Served {
  path: string;
  contentType: string;
  csp: string;
  /** The download name, in `Content-Disposition`. */
  name: string;
  disposition: 'inline' | 'attachment';
  lastModified: Date;
}

/**
 * A video's transcoded MP4 (`?transcoded`) or poster (`?poster`), or null when it isn't
 * written yet (404). `?download` makes either an attachment.
 */
function derivedFile(item: Item, fileName: string, query: Record<string, unknown>): Served | null {
  const disposition = query.download !== undefined ? 'attachment' : 'inline';
  if (query.poster !== undefined) {
    if (!item.posterAt) return null;
    return {
      path: derivedPath(item.key, 'poster'),
      contentType: 'image/jpeg',
      csp: CONTENT_SECURITY_POLICY,
      name: downloadName(fileName, 'jpg'),
      disposition,
      lastModified: item.posterAt,
    };
  }
  if (item.transcodeStatus !== 'done' || !item.transcodedAt) return null;
  return {
    path: derivedPath(item.key, 'transcoded'),
    contentType: 'video/mp4',
    csp: MEDIA_CONTENT_SECURITY_POLICY,
    name: downloadName(fileName, 'mp4'),
    disposition,
    lastModified: item.transcodedAt,
  };
}

/** The original's headers: its detected type, an archive always an attachment. */
function originalFile(
  item: Item,
  type: AcceptedFileType,
  fileName: string,
  uploadedAt: Date,
  download: boolean,
): Served {
  const { contentType, extension } = servedType(type, fileName);
  return {
    path: uploadPath(item.key),
    contentType,
    csp: type.class === 'video' || type.class === 'audio' ? MEDIA_CONTENT_SECURITY_POLICY : CONTENT_SECURITY_POLICY,
    name: downloadName(fileName, extension),
    // Archives have nothing to show: always saved, never opened by the browser.
    disposition: download || type.class === 'archive' ? 'attachment' : 'inline',
    lastModified: uploadedAt,
  };
}

/**
 * Serves a paste (#102) from the DB: its text as `text/plain`, or, when marked as Markdown, the rendered
 * page, as for a `.md` file. `?raw` sends the text, `?download` saves it as `<key>.txt` or `<key>.md`.
 * At most 100 KB and not a file's bytes: no Range, no `Accept-Ranges`, no `Last-Modified`.
 * A protected paste needs a valid signature, like a file, else 403, and is never cached.
 */
function servePaste(event: H3Event, item: Item) {
  if (!isLive(item) || item.content === null) return sendPlainStatus(event, 410);

  const query = getQuery(event);
  const isProtected = item.passwordHash !== null;
  if (isProtected && !verifyContentSignature({ key: item.key, exp: query.exp, sig: query.sig }, contentSigningKey())) {
    return sendPlainStatus(event, 403);
  }
  const headers = isProtected ? PROTECTED_HEADERS : SHARED_HEADERS;
  const download = query.download !== undefined;
  const name = `${item.key}.${item.markdown ? 'md' : 'txt'}`;

  let body: string;
  if (item.markdown && !download && query.raw === undefined) {
    body = renderMarkdownPage({ source: item.content, title: name });
    // No Content-Disposition: inline is the default, and the page isn't the `.md` file to save.
    setResponseHeaders(event, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': MARKDOWN_CONTENT_SECURITY_POLICY,
      ...headers,
    });
  } else {
    body = item.content;
    setResponseHeaders(event, {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Security-Policy': CONTENT_SECURITY_POLICY,
      'Content-Disposition': contentDisposition(name, download ? 'attachment' : 'inline'),
      ...headers,
    });
  }
  setResponseHeaders(event, { 'Content-Length': String(Buffer.byteLength(body)) });
  return event.method === 'HEAD' ? send(event) : body;
}

/**
 * Serves a file's bytes: plain-text 404 for an unknown key or a link (a paste goes to servePaste()),
 * 410 when it isn't live. `?download` sends it as an attachment, and an archive always is. The type is the
 * one detected at upload, and the content is sandboxed on its own domain, never framed.
 * Markdown up to MARKDOWN_RENDER_MAX_BYTES is sent as a rendered page; `?raw` sends its source.
 * A video's `?transcoded` MP4 and `?poster` JPEG (#77) answer 404 until the worker has written them.
 * The bytes answer a single `Range` (206, or 416 when unsatisfiable), so browsers can seek in a video.
 * A password-protected file needs a valid signature (`exp`, `sig`, from the unlock), else 403, and is never cached.
 */
export async function handleContentKey(event: H3Event, key: string) {
  const item = useDb().select().from(items).where(eq(items.key, key)).get();

  if (!item || item.kind === 'link') return sendPlainStatus(event, 404);
  if (item.kind === 'paste') return servePaste(event, item);
  // A live file always has its type and name; treat a missing one as gone rather than crash.
  const type = item.mimeType ? acceptedFileType(item.mimeType) : undefined;
  if (!isLive(item) || !type || item.fileName === null || item.uploadedAt === null) {
    return sendPlainStatus(event, 410);
  }

  const query = getQuery(event);
  const isProtected = item.passwordHash !== null;
  // Checked before the file is opened. Unprotected files ignore `exp` and `sig`.
  if (isProtected && !verifyContentSignature({ key, exp: query.exp, sig: query.sig }, contentSigningKey())) {
    return sendPlainStatus(event, 403);
  }
  const headers = isProtected ? PROTECTED_HEADERS : SHARED_HEADERS;
  const download = query.download !== undefined;

  const derived = type.class === 'video' && (query.transcoded !== undefined || query.poster !== undefined);
  const served = derived
    ? derivedFile(item, item.fileName, query)
    : originalFile(item, type, item.fileName, item.uploadedAt, download);
  if (!served) return sendPlainStatus(event, 404);

  let file;
  try {
    file = await open(served.path, 'r');
  } catch (error) {
    // The bytes are gone (deleted by the operator, or a crash before the DB caught up).
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return sendPlainStatus(event, derived ? 404 : 410);
    throw error;
  }

  let size: number;
  try {
    ({ size } = await file.stat());
  } catch (error) {
    await file.close();
    throw error;
  }

  // Markdown is rendered as a page, unless the source is asked for (`?raw`, `?download`).
  if (!derived && !download && query.raw === undefined && rendersAsMarkdown(type.mime, item.fileName, size)) {
    let source: string;
    try {
      source = await file.readFile('utf8');
    } finally {
      await file.close();
    }

    const html = renderMarkdownPage({ source, title: item.fileName });
    // No Content-Disposition: inline is the default, and the page isn't the `.md` file to save.
    setResponseHeaders(event, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': String(Buffer.byteLength(html)),
      'Content-Security-Policy': MARKDOWN_CONTENT_SECURITY_POLICY,
      ...headers,
    });
    return event.method === 'HEAD' ? send(event) : html;
  }

  // The rendered page above isn't the file's bytes, so only the bytes answer Range requests.
  const lastModified = served.lastModified.toUTCString();
  const fileHeaders = { 'Accept-Ranges': 'bytes', 'Last-Modified': lastModified };
  const range = ifRangeMatches(getRequestHeader(event, 'if-range'), lastModified)
    ? parseRange(getRequestHeader(event, 'range'), size)
    : null;

  if (range === 'unsatisfiable') {
    await file.close();
    setResponseHeaders(event, { ...fileHeaders, 'Content-Range': `bytes */${size}` });
    return sendPlainStatus(event, 416);
  }

  setResponseHeaders(event, {
    'Content-Type': served.contentType,
    'Content-Length': String(range ? range.end - range.start + 1 : size),
    'Content-Security-Policy': served.csp,
    'Content-Disposition': contentDisposition(served.name, served.disposition),
    ...headers,
    ...fileHeaders,
  });
  if (range) {
    setResponseStatus(event, 206);
    setResponseHeader(event, 'Content-Range', `bytes ${range.start}-${range.end}/${size}`);
  }

  // HEAD gets the same status and headers as GET, without the body.
  if (event.method === 'HEAD') {
    await file.close();
    return send(event);
  }

  // The stream closes the file once it's sent (autoClose). Its `end` is inclusive, like a range's.
  return sendStream(event, file.createReadStream(range ?? {}));
}
