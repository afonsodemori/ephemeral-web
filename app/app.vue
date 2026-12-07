<script setup lang="ts">
  // Social preview for every app page (docs/specs/branding.md, "Manifest and social preview").
  // Pages set og:title and og:description; the image URL must be absolute, so it's built from appUrl.
  const { appUrl } = useRuntimeConfig().public;

  // The page follows the visitor's language (docs/specs/i18n.md): `<html lang>` and og:locale
  // (`pt_BR`, Open Graph's form). Nuxt UI's own labels, calendar and time input follow it by
  // themselves: Nuxt UI loads its matching locale when @nuxtjs/i18n is installed, so UApp takes no `locale`.
  const { locale, t } = useI18n();

  useHead({ htmlAttrs: { lang: locale } });

  useSeoMeta({
    ogType: 'website',
    ogSiteName: 'Ephemeral',
    ogLocale: () => locale.value.replace('-', '_'),
    ogImage: new URL('/og-image.png', appUrl).href,
    ogImageWidth: 1200,
    ogImageHeight: 630,
    ogImageAlt: () => t('app.ogImageAlt'),
    twitterCard: 'summary_large_image',
  });
</script>

<template>
  <UApp>
    <NuxtRouteAnnouncer />
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
  </UApp>
</template>
