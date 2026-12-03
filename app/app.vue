<script setup lang="ts">
  // Social preview for every app page (docs/specs/branding.md, "Manifest and social preview").
  // Pages set og:title and og:description; the image URL must be absolute, so it's built from appUrl.
  const { appUrl } = useRuntimeConfig().public;

  useSeoMeta({
    ogType: 'website',
    ogSiteName: 'Ephemeral',
    ogImage: new URL('/og-image.png', appUrl).href,
    ogImageWidth: 1200,
    ogImageHeight: 630,
    ogImageAlt: 'The Ephemeral logo',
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
