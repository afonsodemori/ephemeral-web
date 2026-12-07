<script setup lang="ts">
  import type { Component } from 'vue';
  import { DEFAULT_LOCALE, isLocale, type LocaleCode } from '#shared/i18n/locales';

  // The Terms of Use and the Privacy Policy (docs/specs/i18n.md, Legal pages): one version per
  // language (app/legal/<code>/), the English one binding. A translation starts with a note that
  // says so, and a button that swaps the text to English on this page only: the site's language
  // and the `lang` cookie stay as they are.

  const props = defineProps<{
    title: string;
    /** Every language's version, as SSR-safe async components (an explicit import map in the page). */
    versions: Record<LocaleCode, Component>;
  }>();

  const { t, locale } = useI18n();

  const pageLocale = computed<LocaleCode>(() => (isLocale(locale.value) ? locale.value : DEFAULT_LOCALE));
  const translated = computed(() => pageLocale.value !== DEFAULT_LOCALE);
  /** The visitor asked for the English text. Forgotten on reload and when the language changes. */
  const showEnglish = ref(false);
  watch(pageLocale, () => (showEnglish.value = false));

  /** The language of the text shown: the page's, or English when asked (or when it is English). */
  const textLocale = computed(() => (showEnglish.value ? DEFAULT_LOCALE : pageLocale.value));
  const version = computed(() => props.versions[textLocale.value]);

  const lastUpdated = computed(() => t('legalPage.lastUpdated', { date: legalLastUpdated(pageLocale.value) }));
  const toggle = computed(() => ({
    label: showEnglish.value ? t('legalPage.readTranslation') : t('legalPage.readEnglish'),
    color: 'neutral' as const,
    variant: 'outline' as const,
    onClick: () => (showEnglish.value = !showEnglish.value),
  }));
</script>

<template>
  <UContainer class="py-12">
    <UPageHeader :title="title" :description="lastUpdated" />

    <UAlert
      v-if="translated"
      color="info"
      variant="subtle"
      icon="i-lucide-languages"
      :title="t('legalPage.translationNote')"
      :actions="[toggle]"
      orientation="horizontal"
      class="mt-8 max-w-3xl"
      data-testid="legal-translation-note"
    />

    <!-- No typography plugin: the slot's plain elements are styled here. `lang`: the text's own language. -->
    <div
      :lang="textLocale"
      class="mt-8 max-w-3xl space-y-4 text-default [&_a]:text-primary [&_a]:underline [&_h2]:mt-10 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-highlighted [&_li]:mt-1 [&_ul]:list-disc [&_ul]:pl-6"
    >
      <component :is="version" />
    </div>
  </UContainer>
</template>
