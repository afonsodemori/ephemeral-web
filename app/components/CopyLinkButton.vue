<script setup lang="ts">
  import type { DropdownMenuItem } from '@nuxt/ui';

  // The view page's Copy button (#102): "Copy link" copies the short URL, and a chevron menu copies the
  // item's direct links on the content host. Without direct links (a protected item, whose signed URL is
  // a bearer token), it's a plain "Copy link" button.

  interface DirectLink {
    label: string;
    description?: string;
    /** Null while the target isn't ready (a video's transcoded version): the entry is disabled. */
    url: string | null;
  }

  const props = defineProps<{ shortUrl: string; directLinks: DirectLink[] }>();
  const { t } = useI18n();

  /** `link`, or the index of the direct link just copied: its button shows a check for 2 s. */
  const copied = ref<'link' | number | null>(null);

  async function copy(target: 'link' | number) {
    const value = target === 'link' ? props.shortUrl : props.directLinks[target]?.url;
    if (!value) return;
    await navigator.clipboard.writeText(value);
    copied.value = target;
    setTimeout(() => {
      if (copied.value === target) copied.value = null;
    }, 2000);
  }

  const items = computed<DropdownMenuItem[]>(() =>
    props.directLinks.map((link, index) => ({
      label: link.label,
      description: link.description,
      icon: copied.value === index ? 'i-lucide-check' : 'i-lucide-copy',
      disabled: link.url === null,
      onSelect: () => copy(index),
    })),
  );
</script>

<template>
  <UFieldGroup v-if="directLinks.length > 0" size="sm">
    <UButton
      :icon="copied === 'link' ? 'i-lucide-check' : 'i-lucide-link'"
      :label="copied === 'link' ? t('common.copied') : t('copyLink.copy')"
      color="neutral"
      variant="outline"
      @click="copy('link')"
    />
    <UDropdownMenu :items="items" :content="{ align: 'end' }">
      <UButton
        :icon="typeof copied === 'number' ? 'i-lucide-check' : 'i-lucide-chevron-down'"
        :aria-label="t('copyLink.more')"
        color="neutral"
        variant="outline"
      />
    </UDropdownMenu>
  </UFieldGroup>
  <UButton
    v-else
    :icon="copied === 'link' ? 'i-lucide-check' : 'i-lucide-link'"
    :label="copied === 'link' ? t('common.copied') : t('copyLink.copy')"
    color="neutral"
    variant="outline"
    size="sm"
    @click="copy('link')"
  />
</template>
