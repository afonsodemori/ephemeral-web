// Each host exposes only its own routes. See docs/specs/mvp.md (Host roles).

const KEY_PATH = /^\/[0-9A-Za-z]{7,8}$/;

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

  // Every host answers robots.txt, including the infra healthcheck on 127.0.0.1.
  if (path === '/robots.txt') return;

  if (role === 'short') {
    if (path === '/') return sendRedirect(event, useRuntimeConfig(event).public.appUrl, 302);
    // Short-link redirect route comes in a later issue; until then Nuxt answers 404.
    if (KEY_PATH.test(path)) return;
  }

  // Plain-text 404 instead of createError, so Nuxt's error page (the app shell)
  // never renders on the short-link, user-content or unknown hosts.
  setResponseStatus(event, 404);
  setResponseHeader(event, 'Content-Type', 'text/plain; charset=utf-8');
  return 'Not Found\n';
});
