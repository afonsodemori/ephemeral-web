<script setup lang="ts">
  import type { ItemKind } from '#shared/types/items';

  // Owner delete, with a confirmation: the dashboard list and the view page (#100).
  // The server checks the owner: someone else's item answers 404, like an item already gone.
  // One sentence per kind ("Delete this paste?"): a kind's name is never spliced into another string.

  const props = defineProps<{ itemKey: string; kind: ItemKind }>();
  /** Deleted, or already gone (404): either way the item no longer exists. */
  const emit = defineEmits<{ deleted: [] }>();
  const { t } = useI18n();

  const open = ref(false);
  const deleting = ref(false);
  const error = ref<string | null>(null);

  function onOpenChange(value: boolean) {
    if (deleting.value) return;
    open.value = value;
    if (value) error.value = null;
  }

  async function confirmDelete() {
    deleting.value = true;
    error.value = null;

    try {
      await $fetch(`/api/items/${encodeURIComponent(props.itemKey)}`, { method: 'DELETE' });
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      // 404: already gone (expired or deleted elsewhere), as good as deleted.
      if (status !== 404) {
        error.value = status === 401 ? t('common.errors.sessionExpired') : t(`deleteItem.failed.${props.kind}`);
        return;
      }
    } finally {
      deleting.value = false;
    }

    open.value = false;
    emit('deleted');
  }
</script>

<template>
  <UModal
    :open="open"
    :title="t(`deleteItem.title.${kind}`)"
    :description="t('deleteItem.description')"
    @update:open="onOpenChange"
  >
    <UButton icon="i-lucide-trash-2" :label="t('common.delete')" color="error" variant="outline" size="sm" />

    <template v-if="error" #body>
      <UAlert color="error" variant="subtle" icon="i-lucide-circle-alert" :title="error" />
    </template>

    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton
          :label="t('common.cancel')"
          color="neutral"
          variant="outline"
          :disabled="deleting"
          @click="onOpenChange(false)"
        />
        <UButton :label="t('common.delete')" color="error" :loading="deleting" @click="confirmDelete" />
      </div>
    </template>
  </UModal>
</template>
