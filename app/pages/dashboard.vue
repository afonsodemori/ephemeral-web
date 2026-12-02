<script setup lang="ts">
  definePageMeta({ middleware: 'auth' });

  useSeoMeta({ title: 'Dashboard · ephemeral', robots: 'noindex' });

  const tabs = [
    { label: 'Link', icon: 'i-lucide-link', slot: 'link' as const },
    { label: 'Paste', icon: 'i-lucide-file-text', slot: 'paste' as const },
  ];
</script>

<template>
  <UContainer class="py-12">
    <UPageHeader title="Dashboard" description="Create a short link or a text paste. It expires after 7 days." />

    <UTabs :items="tabs" variant="link" class="mt-8">
      <template #link>
        <div class="pt-4">
          <LinkForm />
        </div>
      </template>
      <template #paste>
        <div class="pt-4">
          <PasteForm />
        </div>
      </template>
    </UTabs>
  </UContainer>
</template>
