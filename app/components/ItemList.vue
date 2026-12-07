<script setup lang="ts">
  import type { DashboardItem } from '#shared/types/items';
  import { classForMime } from '#shared/utils/files';

  defineProps<{ items: DashboardItem[] }>();
  const emit = defineEmits<{ deleted: [] }>();
  const { t, locale } = useI18n();

  const copied = ref<string | null>(null);

  async function copy(item: DashboardItem) {
    await navigator.clipboard.writeText(item.shortUrl);
    copied.value = item.key;
    setTimeout(() => {
      if (copied.value === item.key) copied.value = null;
    }, 2000);
  }

  function itemFileIcon(item: DashboardItem): string {
    return fileIcon(item.mimeType ? classForMime(item.mimeType) : undefined);
  }
</script>

<template>
  <div class="space-y-4">
    <p v-if="items.length === 0" class="text-sm text-muted">{{ t('itemList.empty') }}</p>

    <ul v-else class="divide-y divide-default rounded-md border border-default">
      <li v-for="item in items" :key="item.key" class="flex flex-col gap-2 p-4 sm:flex-row sm:items-center">
        <div class="min-w-0 flex-1 space-y-1">
          <div class="flex items-center gap-2">
            <UBadge :label="t(`common.kind.${item.kind}`)" color="neutral" variant="subtle" size="sm" />
            <UBadge
              v-if="item.protected"
              :label="t('itemList.protected')"
              icon="i-lucide-lock"
              color="neutral"
              variant="outline"
              size="sm"
            />
            <UBadge
              v-if="item.transcodeStatus === 'queued' || item.transcodeStatus === 'running'"
              :label="t('common.transcoding')"
              icon="i-lucide-loader-circle"
              color="neutral"
              variant="outline"
              size="sm"
            />
            <span class="truncate font-mono text-sm">{{ item.shortUrl }}</span>
            <UButton
              :icon="copied === item.key ? 'i-lucide-check' : 'i-lucide-copy'"
              :aria-label="copied === item.key ? t('common.copied') : t('itemList.copyShortUrl')"
              color="neutral"
              variant="ghost"
              size="xs"
              @click="copy(item)"
            />
          </div>
          <p v-if="item.targetUrl" class="truncate text-sm text-muted">{{ item.targetUrl }}</p>
          <p v-else-if="item.kind === 'file'" class="flex min-w-0 items-center gap-1.5 text-sm text-muted">
            <UIcon :name="itemFileIcon(item)" class="size-4 shrink-0" />
            <span class="truncate">{{ item.fileName }}</span>
            <span v-if="item.fileSize !== null" class="shrink-0 text-dimmed">
              · {{ formatBytes(item.fileSize, locale) }}
            </span>
          </p>
          <pre
            v-else-if="item.preview"
            class="line-clamp-2 font-mono text-sm break-all whitespace-pre-wrap text-muted"
            >{{ item.preview }}</pre>
          <!-- NuxtTime formats on the server and again in the browser before hydrating: the visitor's time zone, no mismatch. -->
          <p class="text-xs text-dimmed">
            <i18n-t v-if="item.expiresAt" keypath="itemList.expires" scope="global">
              <template #date>
                <NuxtTime :datetime="item.expiresAt" :locale="locale" date-style="medium" time-style="short" />
              </template>
            </i18n-t>
            <template v-else>{{ t('common.neverExpires') }}</template>
          </p>
        </div>
        <div class="flex shrink-0 gap-2">
          <!-- Every kind opens its page (#100): a link's shows its target, with its own Open. -->
          <UButton
            :to="`/view/${item.key}`"
            icon="i-lucide-external-link"
            :label="t('common.open')"
            color="neutral"
            variant="outline"
            size="sm"
          />
          <DeleteItemButton :item-key="item.key" :kind="item.kind" @deleted="emit('deleted')" />
        </div>
      </li>
    </ul>
  </div>
</template>
