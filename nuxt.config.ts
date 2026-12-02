// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  modules: ['@nuxt/eslint', '@nuxt/ui'],
  css: ['~/assets/css/main.css'],
  runtimeConfig: {
    public: {
      // Override per environment: NUXT_PUBLIC_APP_URL, NUXT_PUBLIC_SHORT_URL, NUXT_PUBLIC_CONTENT_URL
      appUrl: 'http://ephemeral.localhost:3000',
      shortUrl: 'http://fns.localhost:3000',
      contentUrl: 'http://usercontent.localhost:3000',
    },
  },
  typescript: {
    // Typecheck tests and the Vitest config, which no generated tsconfig includes.
    nodeTsConfig: {
      compilerOptions: { types: ['node'] },
      include: ['../test/**/*', '../vitest.config.ts'],
    },
  },
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
});
