export default defineEventHandler((event) => {
  setResponseHeader(event, 'Content-Type', 'text/plain; charset=utf-8');

  return getHostRole(event) === 'app' ? 'User-agent: *\nAllow: /\n' : 'User-agent: *\nDisallow: /\n';
});
