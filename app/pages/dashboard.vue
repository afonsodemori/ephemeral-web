<script setup lang="ts">
  definePageMeta({ middleware: 'auth' });

  useSeoMeta({ title: 'Dashboard · ephemeral', robots: 'noindex' });

  const tabs = [{ label: 'Link', icon: 'i-lucide-link', slot: 'link' as const }];
</script>

<template>
  <UContainer class="py-12">
    <UPageHeader title="Dashboard" description="Create a short link. It expires after 7 days." />

    <UTabs :items="tabs" variant="link" class="mt-8">
      <template #link>
        <div class="pt-4">
          <LinkForm />
        </div>
      </template>
    </UTabs>
  </UContainer>
</template>
