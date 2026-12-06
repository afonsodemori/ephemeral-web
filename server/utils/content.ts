import { open } from 'node:fs/promises';
import type { H3Event } from 'h3';
import { eq } from 'drizzle-orm';
import { acceptedFileType } from '../../shared/utils/files';
import { items } from '../db/schema';
import { contentDisposition, downloadName, servedType } from './file-types';

// User-content host `GET`/`HEAD /<key>`. Rules: docs/specs/files.md (User-content host).

/**
 * Every file, every class: sandboxed, no subresources, and never framed. Not even the app
 * frames user content: PDFs and text are opened directly (docs/decisions.md, 2026-12-06).
 */
export const CONTENT_SECURITY_POLICY = "sandbox; default-src 'none'; frame-ancestors 'none'";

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

  try {
    const { size } = await file.stat();
    const disposition = getQuery(event).download !== undefined ? 'attachment' : 'inline';
    const { contentType, extension } = servedType(type, item.fileName);

    setResponseHeaders(event, {
      'Content-Type': contentType,
      'Content-Length': String(size),
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': CONTENT_SECURITY_POLICY,
      'Content-Disposition': contentDisposition(downloadName(item.fileName, extension), disposition),
      'Cache-Control': 'private, max-age=300',
      'X-Robots-Tag': 'noindex, nofollow',
      'Referrer-Policy': 'no-referrer',
      'Cross-Origin-Resource-Policy': 'cross-origin',
    });
  } catch (error) {
    await file.close();
    throw error;
  }

  if (event.method === 'HEAD') {
    await file.close();
    return send(event);
  }

  // The stream closes the file once it's sent (autoClose).
  return sendStream(event, file.createReadStream());
}
