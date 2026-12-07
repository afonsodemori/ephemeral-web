<script setup lang="ts">
  import { isLocale, LOCALES } from '#shared/i18n/locales';

  // The footer's language select (docs/specs/i18n.md). Picking a language switches it at once
  // (no reload, same URL) and remembers it in the `lang` cookie.
  const { locale, setLocale, t } = useI18n();
  const { appUrl } = useRuntimeConfig().public;

  // The only place that writes the cookie: the i18n module reads it but never writes it
  // (nuxt.config.ts, `useCookie: false`). Host-only, a locale code and nothing else.
  const langCookie = useCookie<string | null>('lang', {
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
    sameSite: 'lax',
    secure: appUrl.startsWith('https:'),
  });

  // Each language's own flag (public/flags/<code>.svg, the owner's set: Catalan gets the Senyera,
  // not Spain's flag), round, next to its native name. Decorative: the name says it all.
  const flag = (code: string) => ({ src: `/flags/${code}.svg`, alt: '' });
  const items = LOCALES.map(({ code, name }) => ({ label: name, value: code, avatar: flag(code) }));

  async function select(code: string) {
    if (!isLocale(code) || code === locale.value) return;
    langCookie.value = code;
    await setLocale(code);
  }
</script>

<template>
  <USelect
    :model-value="locale"
    :items="items"
    variant="ghost"
    size="sm"
    :avatar="flag(locale)"
    :aria-label="t('language.label')"
    data-testid="language-select"
    @update:model-value="select"
  >
    <!-- Each name in its own language, so screen readers pronounce it right. -->
    <template #default="{ item }">
      <span v-if="item" :lang="item.value">{{ item.label }}</span>
    </template>
    <template #item-label="{ item }">
      <span :lang="item.value">{{ item.label }}</span>
    </template>
  </USelect>
</template>
