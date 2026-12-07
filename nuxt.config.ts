import { DEFAULT_LOCALE, LOCALES } from './shared/i18n/locales';

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  modules: ['@nuxt/eslint', '@nuxt/ui', 'nuxt-auth-utils', '@nuxtjs/i18n'],
  css: ['~/assets/css/main.css'],
  app: {
    head: {
      // The static icons and the manifest (docs/specs/branding.md), written by `npm run icons`. Set here, never per page.
      link: [
        { rel: 'icon', href: '/favicon.ico', sizes: '32x32' },
        { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' },
        { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
        { rel: 'manifest', href: '/site.webmanifest' },
      ],
    },
  },
  // Follow the device's light/dark setting (Nuxt UI's default, stated for intent). No toggle.
  colorMode: { preference: 'system' },
  // The app host's languages (docs/specs/i18n.md). Same URLs in every language: no prefix, no hreflang.
  i18n: {
    strategy: 'no_prefix',
    defaultLocale: DEFAULT_LOCALE,
    // One message file per locale in i18n/locales/, loaded when the locale is first used.
    locales: LOCALES.map(({ code, name }) => ({ code, language: code, name, file: `${code}.json` })),
    // The `lang` cookie, then Accept-Language (SSR) or navigator.languages, then English.
    // useCookie: false still reads the cookie but never writes it: only the footer's
    // language select (LanguageSelect.vue) does, so a first visit keeps following the browser.
    detectBrowserLanguage: { useCookie: false, cookieKey: 'lang', fallbackLocale: DEFAULT_LOCALE },
  },
  runtimeConfig: {
    // Relative paths resolve against the working directory.
    // Override per environment: NUXT_DATABASE_PATH, NUXT_MIGRATIONS_DIR
    databasePath: '.data/db.sqlite',
    migrationsDir: 'server/db/migrations',
    // Uploaded files (docs/specs/files.md), on the same disk as the database. Override: NUXT_UPLOADS_DIR.
    uploadsDir: '.data/uploads',
    // A create is refused (507) if the file would leave less free space than this. Override: NUXT_UPLOADS_MIN_FREE_BYTES.
    uploadsMinFreeBytes: 2 * 1024 * 1024 * 1024,
    // Most bytes one upload request (a chunk) carries, sent to the client by POST /api/files.
    // Keep the app host proxy's body limit a little above it. Override: NUXT_UPLOAD_CHUNK_BYTES.
    uploadChunkBytes: 10 * 1024 * 1024,
    // Comma-separated `provider:id` entries, e.g. google:1234 (NUXT_ADMIN_USERS). Read only through isAdmin().
    adminUsers: '',
    // Abuse report emails through Resend (server/utils/notify.ts). Without the API key
    // the email is only logged. Override per environment: NUXT_EMAIL_API_KEY,
    // NUXT_EMAIL_FROM, NUXT_ABUSE_NOTIFY_TO. NUXT_EMAIL_API_URL exists for tests.
    emailApiKey: '',
    emailFrom: '',
    abuseNotifyTo: '',
    emailApiUrl: 'https://api.resend.com/emails',
    // Reported by /health.json. NUXT_ENVIRONMENT is set per environment (staging, production).
    // NUXT_BUILD_VERSION (image tag) and NUXT_BUILD_TIME (ISO 8601) are baked in by the image build.
    environment: 'development',
    buildVersion: 'dev',
    buildTime: '',
    public: {
      // Override per environment: NUXT_PUBLIC_APP_URL, NUXT_PUBLIC_SHORT_URL, NUXT_PUBLIC_CONTENT_URL
      appUrl: 'http://localhost:3000',
      shortUrl: 'http://fns.localhost:3000',
      contentUrl: 'http://usercontent.localhost:3000',
    },
  },
  routeRules: {
    // Paste pages are public but never indexed (with the robots meta tag on the page).
    '/view/**': { headers: { 'X-Robots-Tag': 'noindex' } },
  },
  typescript: {
    // Typecheck tests, scripts and the Vitest config, which no generated tsconfig includes.
    nodeTsConfig: {
      compilerOptions: { types: ['node'] },
      include: ['../test/**/*', '../scripts/**/*', '../vitest.config.ts', '../drizzle.config.ts'],
      // Test-only server handlers use Nitro auto-imports: the server tsconfig checks them.
      exclude: ['../test/fixtures/server/**/*'],
    },
  },
  nitro: {
    // Scheduled tasks run inside the Node server (no external cron).
    experimental: { tasks: true },
    scheduledTasks: {
      // Hourly: tombstone expired items, delete old abuse reports (server/tasks/).
      '0 * * * *': ['items:purge', 'reports:purge'],
    },
    typescript: {
      tsConfig: { include: ['../test/fixtures/server/**/*'] },
    },
  },
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
});
