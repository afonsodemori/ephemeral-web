<script setup lang="ts">
  definePageMeta({ middleware: 'guest' });

  useSeoMeta({
    title: 'ephemeral: short links and pastes that expire',
    description:
      'Shorten a link or share a text paste. Everything expires within 7 days. Sign in with GitHub to create.',
  });

  const features = [
    {
      icon: 'i-lucide-link',
      title: 'Short links',
      description: 'Turn a long URL into a short one that is easy to share.',
    },
    {
      icon: 'i-lucide-file-text',
      title: 'Text pastes',
      description: 'Share a snippet of plain text through a short link.',
    },
    {
      icon: 'i-lucide-timer',
      title: 'Everything expires',
      description: 'Links and pastes stop working after at most 7 days.',
    },
  ];
</script>

<template>
  <div>
    <UPageHero
      title="Short links and pastes that expire"
      description="Shorten a link or share a text paste. Everything is gone within 7 days. Sign in with GitHub to create one."
    />

    <UPageSection :features="features" />
  </div>
</template>
