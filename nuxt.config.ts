// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  modules: ['@nuxt/eslint', '@nuxt/ui', 'nuxt-auth-utils'],
  css: ['~/assets/css/main.css'],
  runtimeConfig: {
    // Relative paths resolve against the working directory.
    // Override per environment: NUXT_DATABASE_PATH, NUXT_MIGRATIONS_DIR
    databasePath: '.data/db.sqlite',
    migrationsDir: 'server/db/migrations',
    // Comma-separated numeric GitHub user IDs (NUXT_ADMIN_GITHUB_IDS). Read only through isAdmin().
    adminGithubIds: '',
    public: {
      // Override per environment: NUXT_PUBLIC_APP_URL, NUXT_PUBLIC_SHORT_URL, NUXT_PUBLIC_CONTENT_URL
      appUrl: 'http://ephemeral.localhost:3000',
      shortUrl: 'http://fns.localhost:3000',
      contentUrl: 'http://usercontent.localhost:3000',
    },
  },
  routeRules: {
    // Paste pages are public but never indexed (with the robots meta tag on the page).
    '/view/**': { headers: { 'X-Robots-Tag': 'noindex' } },
  },
  typescript: {
    // Typecheck tests and the Vitest config, which no generated tsconfig includes.
    nodeTsConfig: {
      compilerOptions: { types: ['node'] },
      include: ['../test/**/*', '../vitest.config.ts', '../drizzle.config.ts'],
      // Test-only server handlers use Nitro auto-imports: the server tsconfig checks them.
      exclude: ['../test/fixtures/server/**/*'],
    },
  },
  nitro: {
    // Scheduled tasks run inside the Node server (no external cron).
    experimental: { tasks: true },
    scheduledTasks: {
      // Hourly: tombstone expired items (server/tasks/items/purge.ts).
      '0 * * * *': ['items:purge'],
    },
    typescript: {
      tsConfig: { include: ['../test/fixtures/server/**/*'] },
    },
  },
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
});
