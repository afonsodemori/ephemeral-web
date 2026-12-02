<script setup lang="ts">
  definePageMeta({ middleware: 'auth' });

  useSeoMeta({ title: 'Dashboard · ephemeral', robots: 'noindex' });
</script>

<template>
  <UContainer class="py-12">
    <UPageHeader title="Dashboard" description="Creating links and pastes is coming soon." />
  </UContainer>
</template>
