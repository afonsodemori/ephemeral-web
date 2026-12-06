import { open } from 'node:fs/promises';
import type { H3Event } from 'h3';
import { eq } from 'drizzle-orm';
import { acceptedFileType, rendersAsMarkdown } from '../../shared/utils/files';
import { items } from '../db/schema';
import { contentDisposition, downloadName, servedType } from './file-types';
import { renderMarkdownPage } from './markdown-page';

// User-content host `GET`/`HEAD /<key>`. Rules: docs/specs/files.md (User-content host).

/**
 * Every file, every class: sandboxed, no subresources, and never framed. Not even the app
 * frames user content: PDFs and text are opened directly (docs/decisions.md, 2026-12-06).
 */
export const CONTENT_SECURITY_POLICY = "sandbox; default-src 'none'; frame-ancestors 'none'";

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

/**
 * Plain-text status for the content host. Never createError: Nuxt's error page (the app
 * shell) must not render here, nor the short host's branded page.
 */
export function sendPlainStatus(event: H3Event, status: 404 | 410): string {
  setResponseStatus(event, status);
  setResponseHeaders(event, {
    'Content-Type': 'text/plain; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
  });
  return status === 404 ? 'Not Found\n' : 'Gone\n';
}

/**
 * Serves a file's bytes: plain-text 404 for an unknown key or one that isn't a file,
 * 410 when it isn't live. `?download` sends it as an attachment. The type is the
 * one detected at upload, and the content is sandboxed on its own domain, never framed.
 * Markdown up to MARKDOWN_RENDER_MAX_BYTES is sent as a rendered page; `?raw` sends its source.
 */
export async function handleContentKey(event: H3Event, key: string) {
  const item = useDb().select().from(items).where(eq(items.key, key)).get();

  if (!item || item.kind !== 'file') return sendPlainStatus(event, 404);
  // A live file always has its type and name; treat a missing one as gone rather than crash.
  const type = item.mimeType ? acceptedFileType(item.mimeType) : undefined;
  if (!isLive(item) || !type || item.fileName === null) return sendPlainStatus(event, 410);

  let file;
  try {
    file = await open(uploadPath(key), 'r');
  } catch (error) {
    // The bytes are gone (deleted by the operator, or a crash before the DB caught up).
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return sendPlainStatus(event, 410);
    throw error;
  }

  let size: number;
  try {
    ({ size } = await file.stat());
  } catch (error) {
    await file.close();
    throw error;
  }

  const query = getQuery(event);
  const download = query.download !== undefined;

  // Markdown is rendered as a page, unless the source is asked for (`?raw`, `?download`).
  if (!download && query.raw === undefined && rendersAsMarkdown(type.mime, item.fileName, size)) {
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
      ...SHARED_HEADERS,
    });
    return event.method === 'HEAD' ? send(event) : html;
  }

  const { contentType, extension } = servedType(type, item.fileName);
  setResponseHeaders(event, {
    'Content-Type': contentType,
    'Content-Length': String(size),
    'Content-Security-Policy': CONTENT_SECURITY_POLICY,
    'Content-Disposition': contentDisposition(
      downloadName(item.fileName, extension),
      download ? 'attachment' : 'inline',
    ),
    ...SHARED_HEADERS,
  });

  if (event.method === 'HEAD') {
    await file.close();
    return send(event);
  }

  // The stream closes the file once it's sent (autoClose).
  return sendStream(event, file.createReadStream());
}
