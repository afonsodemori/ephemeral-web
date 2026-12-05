// Fixed hosts for e2e tests, passed to the server through runtimeConfig env
// so tests never depend on the dev defaults in nuxt.config.ts.
export const hosts = {
  app: 'app.test',
  short: 'short.test',
  content: 'content.test',
} as const;

export const hostEnv = {
  NUXT_PUBLIC_APP_URL: `http://${hosts.app}`,
  NUXT_PUBLIC_SHORT_URL: `http://${hosts.short}`,
  NUXT_PUBLIC_CONTENT_URL: `http://${hosts.content}`,
};
