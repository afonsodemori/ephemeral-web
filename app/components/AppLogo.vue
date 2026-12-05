<script setup lang="ts">
  import { path, pixels, viewBox } from '#shared/logo-mark';

  // The color comes from the parent (e.g. class="text-primary"): the SVG fills with currentColor.
  const { size = 24, wordmark = false } = defineProps<{
    /** Width and height of the mark, in px. */
    size?: number;
    /** Show "Ephemeral" next to the mark. The text then names the logo and the SVG is hidden. */
    wordmark?: boolean;
  }>();
</script>

<template>
  <span class="inline-flex items-center gap-2">
    <svg
      xmlns="http://www.w3.org/2000/svg"
      :viewBox="viewBox"
      :width="size"
      :height="size"
      fill="currentColor"
      class="shrink-0"
      :role="wordmark ? undefined : 'img'"
      :aria-label="wordmark ? undefined : 'Ephemeral'"
      :aria-hidden="wordmark ? 'true' : undefined"
    >
      <path fill-rule="evenodd" :d="path" />
      <rect
        v-for="p in pixels"
        :key="`${p.x},${p.y}`"
        :x="p.x"
        :y="p.y"
        :width="p.size"
        :height="p.size"
        :opacity="p.opacity"
      />
    </svg>
    <span v-if="wordmark" class="font-semibold">Ephemeral</span>
  </span>
</template>
