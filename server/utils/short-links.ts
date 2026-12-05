import type { H3Event } from 'h3';
import { eq } from 'drizzle-orm';
import { items } from '../db/schema';

// Short-host `/:key` handling. Rules: docs/specs/mvp.md (Redirects).

const PAGE_HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
};

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
}

/** Self-contained 404/410 page: no app layout, no Nuxt error page, no session. */
function sendStatusPage(event: H3Event, status: 404 | 410, message: string, appUrl: string): string {
  setResponseStatus(event, status);
  setResponseHeaders(event, PAGE_HEADERS);

  const href = escapeHtml(appUrl);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${message}</title>
<style>
body { font-family: system-ui, sans-serif; display: grid; place-items: center; min-height: 100vh; margin: 0; color: #18181b; background: #fafafa; }
main { text-align: center; padding: 1rem; }
h1 { font-size: 1.25rem; font-weight: 600; }
a { color: inherit; }
</style>
</head>
<body>
<main>
<h1>${message}</h1>
<p><a href="${href}">Go to Ephemeral</a></p>
</main>
</body>
</html>
`;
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

  if (!item) return sendStatusPage(event, 404, "This link doesn't exist", appUrl);
  if (!isLive(item)) return sendStatusPage(event, 410, 'This link has expired or was removed', appUrl);

  // Protected links go to the view page, which asks for the password.
  if (item.kind === 'link' && item.passwordHash === null) {
    // A live link always has a target; treat a missing one as gone rather than crash.
    if (!item.targetUrl) return sendStatusPage(event, 410, 'This link has expired or was removed', appUrl);
    return sendRedirect(event, item.targetUrl, 302);
  }

  // Pastes, protected links (and files, later) have their page on the app host.
  return sendRedirect(event, viewUrlFor({ appUrl }, key), 302);
}
