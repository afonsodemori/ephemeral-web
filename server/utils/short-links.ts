import type { H3Event } from 'h3';
import { eq } from 'drizzle-orm';
import { items } from '../db/schema';
import { pickLocale } from '../../shared/i18n/locales';
import { renderStatusPage } from './status-page';

// Short-host `/:key` handling. Rules: docs/specs/hosts.md (Redirects).

const PAGE_HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'",
  'Cache-Control': 'no-store',
  Vary: 'Accept-Language',
};

/**
 * The short host's branded 404/410 page, in the browser's language (server/utils/status-page.ts).
 * No app layout, no Nuxt error page, no session.
 */
export function sendStatusPage(event: H3Event, status: 404 | 410): string {
  const locale = pickLocale(getRequestHeader(event, 'accept-language'));

  setResponseStatus(event, status);
  setResponseHeaders(event, { ...PAGE_HEADERS, 'Content-Language': locale });

  return renderStatusPage({ status, locale, appUrl: useRuntimeConfig(event).public.appUrl });
}

/**
 * Answers `<short-host>/:key`: 302 to an unprotected link's target, or to the
 * item's page on the app host (pastes, password-protected links), 404 for an unknown key, 410 for an item that isn't live.
 * Never 301, and never cached, so disabling a link takes effect at once.
 */
export function handleShortKey(event: H3Event, key: string) {
  const { appUrl } = useRuntimeConfig(event).public;
  setResponseHeader(event, 'Cache-Control', 'no-store');

  const item = useDb().select().from(items).where(eq(items.key, key)).get();

  if (!item) return sendStatusPage(event, 404);
  if (!isLive(item)) return sendStatusPage(event, 410);

  // Protected links go to the view page, which asks for the password.
  if (item.kind === 'link' && item.passwordHash === null) {
    // A live link always has a target; treat a missing one as gone rather than crash.
    if (!item.targetUrl) return sendStatusPage(event, 410);
    return sendRedirect(event, item.targetUrl, 302);
  }

  // Pastes, protected links (and files, later) have their page on the app host.
  return sendRedirect(event, viewUrlFor({ appUrl }, key), 302);
}
