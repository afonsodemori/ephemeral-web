<script setup lang="ts">
  // Preview and Raw (#102) for a paste or a text file: both open the content host in a new tab, never the
  // app host, which shows text only escaped. Preview is the rendered Markdown page, Raw the plain text.

  defineProps<{ previewUrl: string | null; rawUrl: string }>();
  const { t } = useI18n();
</script>

<template>
  <UButton
    v-if="previewUrl"
    :to="previewUrl"
    external
    target="_blank"
    rel="noopener noreferrer"
    icon="i-lucide-eye"
    :label="t('textOpen.preview')"
    color="neutral"
    variant="outline"
    size="sm"
  />
  <UButton
    :to="rawUrl"
    external
    target="_blank"
    rel="noopener noreferrer"
    icon="i-lucide-file-code"
    :label="t('textOpen.raw')"
    color="neutral"
    variant="outline"
    size="sm"
  />
</template>
