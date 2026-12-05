<script setup lang="ts">
  defineProps<{ title: string }>();
</script>

<template>
  <UContainer class="py-12">
    <UPageHeader :title="title" :description="`Last updated: ${legal.lastUpdated}`" />

    <!-- No typography plugin: the slot's plain elements are styled here. -->
    <div
      class="mt-8 max-w-3xl space-y-4 text-default [&_a]:text-primary [&_a]:underline [&_h2]:mt-10 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-highlighted [&_li]:mt-1 [&_ul]:list-disc [&_ul]:pl-6"
    >
      <slot />
    </div>
  </UContainer>
</template>
