<script setup lang="ts">
  import type { ItemKind } from '#shared/types/items';

  // The view page's last button (#100): Delete for the item's owner, who then goes back to the
  // dashboard, and Report for anyone else. Reporting one's own item makes no sense.

  defineProps<{ itemKey: string; kind: ItemKind; owned: boolean }>();
  const { t } = useI18n();
</script>

<template>
  <DeleteItemButton v-if="owned" :item-key="itemKey" :kind="kind" @deleted="navigateTo('/dashboard')" />
  <UButton
    v-else
    :to="{ path: '/report', query: { key: itemKey } }"
    icon="i-lucide-flag"
    :label="t('common.report')"
    color="neutral"
    variant="outline"
    size="sm"
  />
</template>
