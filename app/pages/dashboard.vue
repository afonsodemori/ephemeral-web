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
  // Only picks which expiry options to show: the server checks the role on every create.
  const { data: me } = await useFetch<{ isAdmin: boolean }>('/api/me');
  const isAdmin = computed(() => me.value?.isAdmin ?? false);
</script>

<template>
  <UContainer class="py-12">
    <UPageHeader title="Dashboard" description="Create a short link or a text paste, and choose when it expires." />

    <UTabs :items="tabs" variant="link" class="mt-8">
      <template #link>
        <div class="pt-4">
          <LinkForm :is-admin="isAdmin" @created="refresh()" />
        </div>
      </template>
      <template #paste>
        <div class="pt-4">
          <PasteForm :is-admin="isAdmin" @created="refresh()" />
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
