<script setup lang="ts">
  import type { Component } from 'vue';
  import type { LocaleCode } from '#shared/i18n/locales';

  const { t } = useI18n();
  useSeoMeta({
    title: () => t('privacy.seo.title'),
    description: () => t('privacy.seo.description'),
    ogTitle: () => t('privacy.seo.title'),
    ogDescription: () => t('privacy.seo.description'),
  });

  // The Privacy Policy in each language (docs/specs/i18n.md, Legal pages), English binding. Async: only
  // the version shown is loaded, and SSR renders it. A Record, so a new locale without one fails the typecheck.
  const versions: Record<LocaleCode, Component> = {
    'en-US': defineAsyncComponent(() => import('~/legal/en-US/Privacy.vue')),
    'es-ES': defineAsyncComponent(() => import('~/legal/es-ES/Privacy.vue')),
    'pt-BR': defineAsyncComponent(() => import('~/legal/pt-BR/Privacy.vue')),
    'it-IT': defineAsyncComponent(() => import('~/legal/it-IT/Privacy.vue')),
    'fr-FR': defineAsyncComponent(() => import('~/legal/fr-FR/Privacy.vue')),
    'ca-ES': defineAsyncComponent(() => import('~/legal/ca-ES/Privacy.vue')),
    'el-GR': defineAsyncComponent(() => import('~/legal/el-GR/Privacy.vue')),
  };
</script>

<template>
  <LegalPage :title="t('privacy.title')" :versions="versions" />
</template>
