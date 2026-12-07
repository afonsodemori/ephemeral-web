<script lang="ts">
  import type { MetadataRow } from '#shared/media-metadata';

  export type PrivacyCheckState =
    { kind: 'reading' } | { kind: 'found'; rows: MetadataRow[] } | { kind: 'none' } | { kind: 'avif' };
</script>

<script setup lang="ts">
  // The File tab's Privacy check (#96, docs/specs/files.md, Metadata). Values come from the
  // picked file: rendered as escaped text only.

  defineProps<{ state: PrivacyCheckState; disabled?: boolean }>();
  const remove = defineModel<boolean>('remove', { required: true });
</script>

<template>
  <section class="space-y-3 rounded-md border border-default bg-elevated/50 p-3" aria-labelledby="privacy-check-title">
    <div class="flex items-center gap-2">
      <UIcon name="i-lucide-shield-alert" class="size-5 shrink-0 text-warning" />
      <h3 id="privacy-check-title" class="text-sm font-semibold">Privacy check</h3>
    </div>

    <p v-if="state.kind === 'reading'" class="text-sm text-muted">Checking for metadata…</p>

    <template v-else-if="state.kind === 'found'">
      <p class="text-sm text-muted">
        This file carries the details below. They'll be shared with it unless you remove them.
      </p>
      <dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
        <template v-for="row in state.rows" :key="row.label">
          <dt class="text-muted">{{ row.label }}</dt>
          <dd class="break-words">{{ row.value }}</dd>
        </template>
      </dl>
      <UCheckbox v-model="remove" label="Remove this data before sharing" :disabled="disabled" />
    </template>

    <template v-else-if="state.kind === 'none'">
      <p class="text-sm text-muted">No metadata found, but some may be present that this page can't read.</p>
      <UCheckbox v-model="remove" label="Remove any metadata before sharing" :disabled="disabled" />
    </template>

    <p v-else class="text-sm text-muted">AVIF images are uploaded as they are: their metadata can't be removed.</p>
  </section>
</template>
