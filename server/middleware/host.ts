// Each host exposes only its own routes. See docs/specs/mvp.md (Host roles).

import { KEY_CHARS } from '../../shared/utils/keys';

const KEY_PATH = new RegExp(`^/${KEY_CHARS}$`);

const APP_SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
};

export default defineEventHandler((event) => {
  const role = getHostRole(event);

  if (role === 'app') {
    setResponseHeaders(event, APP_SECURITY_HEADERS);
    return;
  }

  const path = getRequestURL(event).pathname;

  // Every host answers robots.txt and the health check, including 127.0.0.1 (the container healthcheck).
  if (path === '/robots.txt' || path === '/health.json') return;

  if (role === 'short') {
    if (path === '/') return sendRedirect(event, useRuntimeConfig(event).public.appUrl, 302);
    if (KEY_PATH.test(path)) return handleShortKey(event, path.slice(1));
    // Paths that can never be a key get the same branded 404 as an unknown key.
    return sendStatusPage(event, 404);
  }

  // Plain-text 404 instead of createError, so Nuxt's error page (the app shell)
  // never renders on the user-content or unknown hosts.
  setResponseStatus(event, 404);
  setResponseHeader(event, 'Content-Type', 'text/plain; charset=utf-8');
  return 'Not Found\n';
});
