<script setup lang="ts">
  import type { Component } from 'vue';
  import type { LocaleCode } from '#shared/i18n/locales';

  const { t } = useI18n();
  useSeoMeta({
    title: () => t('terms.seo.title'),
    description: () => t('terms.seo.description'),
    ogTitle: () => t('terms.seo.title'),
    ogDescription: () => t('terms.seo.description'),
  });

  // The Terms of Use in each language (docs/specs/i18n.md, Legal pages), English binding. Async: only
  // the version shown is loaded, and SSR renders it. A Record, so a new locale without one fails the typecheck.
  const versions: Record<LocaleCode, Component> = {
    'en-US': defineAsyncComponent(() => import('~/legal/en-US/Terms.vue')),
    'es-ES': defineAsyncComponent(() => import('~/legal/es-ES/Terms.vue')),
    'pt-BR': defineAsyncComponent(() => import('~/legal/pt-BR/Terms.vue')),
    'it-IT': defineAsyncComponent(() => import('~/legal/it-IT/Terms.vue')),
    'fr-FR': defineAsyncComponent(() => import('~/legal/fr-FR/Terms.vue')),
    'ca-ES': defineAsyncComponent(() => import('~/legal/ca-ES/Terms.vue')),
    'el-GR': defineAsyncComponent(() => import('~/legal/el-GR/Terms.vue')),
  };
</script>

<template>
  <LegalPage :title="t('terms.title')" :versions="versions" />
</template>
