export default defineEventHandler((event) => {
  const { appUrl } = useRuntimeConfig(event).public;
  const isAppHost = getRequestHost(event) === new URL(appUrl).host;

  setResponseHeader(event, 'Content-Type', 'text/plain; charset=utf-8');

  return isAppHost ? 'User-agent: *\nAllow: /\n' : 'User-agent: *\nDisallow: /\n';
});
