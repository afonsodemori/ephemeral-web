<script setup lang="ts">
  // "Expires in 3 hours" (the exact date in a tooltip) or "Never expires", on the view page,
  // in the page's language: the sentence is a message, the times come from Intl.

  defineProps<{ expiresAt: string | null }>();
  const { t, locale } = useI18n();
</script>

<template>
  <template v-if="!expiresAt">{{ t('common.neverExpires') }}</template>
  <i18n-t v-else keypath="itemExpiry.expires" scope="global">
    <template #time>
      <UTooltip>
        <NuxtTime :datetime="expiresAt" :locale="locale" relative class="underline decoration-dotted" />
        <template #content>
          <NuxtTime :datetime="expiresAt" :locale="locale" date-style="medium" time-style="short" />
        </template>
      </UTooltip>
    </template>
  </i18n-t>
</template>
