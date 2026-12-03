<script setup lang="ts">
  import type { DashboardItem } from '#shared/types/items';

  definePageMeta({ middleware: 'auth' });

  useSeoMeta({
    title: 'Dashboard · Ephemeral',
    ogTitle: 'Dashboard · Ephemeral',
    ogDescription: 'Create short links and pastes that expire, and manage your own.',
    robots: 'noindex',
  });

  const tabs = [
    { label: 'Link', icon: 'i-lucide-link', slot: 'link' as const },
    { label: 'Paste', icon: 'i-lucide-file-text', slot: 'paste' as const },
  ];

  const { data: items, error, refresh } = await useFetch<DashboardItem[]>('/api/items', { default: () => [] });
</script>

<template>
  <UContainer class="py-12">
    <UPageHeader title="Dashboard" description="Create a short link or a text paste. It expires after 7 days." />

    <UTabs :items="tabs" variant="link" class="mt-8">
      <template #link>
        <div class="pt-4">
          <LinkForm @created="refresh()" />
        </div>
      </template>
      <template #paste>
        <div class="pt-4">
          <PasteForm @created="refresh()" />
        </div>
      </template>
    </UTabs>

    <section class="mt-12">
      <h2 class="mb-4 text-lg font-semibold">Your items</h2>
      <UAlert
        v-if="error"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-alert"
        title="Could not load your items."
        class="mb-4"
      />
      <ItemList :items="items" @deleted="refresh()" />
    </section>
  </UContainer>
</template>
