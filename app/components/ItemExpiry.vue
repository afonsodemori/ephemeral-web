<script setup lang="ts">
  // "Expires in 3 hours" (the exact date in a tooltip) or "Never expires", on the view page.

  defineProps<{ expiresAt: string | null }>();
</script>

<template>
  <template v-if="!expiresAt">Never expires</template>
  <template v-else>
    Expires
    <UTooltip>
      <NuxtTime :datetime="expiresAt" relative class="underline decoration-dotted" />
      <template #content>
        <NuxtTime :datetime="expiresAt" date-style="medium" time-style="short" />
      </template>
    </UTooltip>
  </template>
</template>
