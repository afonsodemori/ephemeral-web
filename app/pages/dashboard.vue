<script setup lang="ts">
  import type { DashboardItem } from '#shared/types/items';

  definePageMeta({ middleware: 'auth' });

  const { t } = useI18n();

  useSeoMeta({
    title: () => t('dashboard.seo.title'),
    ogTitle: () => t('dashboard.seo.title'),
    ogDescription: () => t('dashboard.seo.description'),
    robots: 'noindex',
  });

  const { data: items, error, refresh } = await useFetch<DashboardItem[]>('/api/items', { default: () => [] });
  // Only picks which expiry options and tabs to show: the server checks the role on every create.
  const { data: me } = await useFetch<{ isAdmin: boolean }>('/api/me');
  const isAdmin = computed(() => me.value?.isAdmin ?? false);

  // Files are admin-only until #78.
  const tabs = computed(() => [
    { label: t('common.kind.link'), icon: 'i-lucide-link', slot: 'link' as const },
    { label: t('common.kind.paste'), icon: 'i-lucide-file-text', slot: 'paste' as const },
    ...(isAdmin.value ? [{ label: t('common.kind.file'), icon: 'i-lucide-upload', slot: 'file' as const }] : []),
  ]);
  const description = computed(() =>
    isAdmin.value ? t('dashboard.descriptionWithFiles') : t('dashboard.description'),
  );
</script>

<template>
  <UContainer class="py-12">
    <UPageHeader :title="t('dashboard.title')" :description="description" />

    <UTabs :items="tabs" variant="link" class="mt-8">
      <template #link>
        <div class="pt-4">
          <LinkForm :is-admin="isAdmin" />
        </div>
      </template>
      <template #paste>
        <div class="pt-4">
          <PasteForm :is-admin="isAdmin" />
        </div>
      </template>
      <template #file>
        <div class="pt-4">
          <FileForm :is-admin="isAdmin" />
        </div>
      </template>
    </UTabs>

    <section class="mt-12">
      <h2 class="mb-4 text-lg font-semibold">{{ t('dashboard.yourItems') }}</h2>
      <UAlert
        v-if="error"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-alert"
        :title="t('dashboard.loadError')"
        class="mb-4"
      />
      <ItemList :items="items" @deleted="refresh()" />
    </section>
  </UContainer>
</template>
