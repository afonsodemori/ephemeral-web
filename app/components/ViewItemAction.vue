<script setup lang="ts">
  // The view page's last button (#100): Delete for the item's owner, who then goes back to the
  // dashboard, and Report for anyone else. Reporting one's own item makes no sense.

  defineProps<{ itemKey: string; kindLabel: string; owned: boolean }>();
</script>

<template>
  <DeleteItemButton v-if="owned" :item-key="itemKey" :kind-label="kindLabel" @deleted="navigateTo('/dashboard')" />
  <UButton
    v-else
    :to="{ path: '/report', query: { key: itemKey } }"
    icon="i-lucide-flag"
    label="Report"
    color="neutral"
    variant="outline"
    size="sm"
  />
</template>
