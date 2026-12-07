<script lang="ts">
  import type { MetadataRow } from '#shared/media-metadata';

  export type PrivacyCheckState =
    { kind: 'reading' } | { kind: 'found'; rows: MetadataRow[] } | { kind: 'none' } | { kind: 'avif' };
</script>

<script setup lang="ts">
  // The File tab's Privacy check (#96, docs/specs/files.md, Metadata). Values come from the
  // picked file: rendered as escaped text only, as they are. Row labels are message keys
  // (`metadata.camera`), and so are the values this page names itself ("Embedded picture").

  defineProps<{ state: PrivacyCheckState; disabled?: boolean }>();
  const remove = defineModel<boolean>('remove', { required: true });
  const { t } = useI18n();

  const valueOf = (row: MetadataRow) => ('value' in row ? row.value : row.valueKeys.map((key) => t(key)).join(', '));
</script>

<template>
  <section class="space-y-3 rounded-md border border-default bg-elevated/50 p-3" aria-labelledby="privacy-check-title">
    <div class="flex items-center gap-2">
      <UIcon name="i-lucide-shield-alert" class="size-5 shrink-0 text-warning" />
      <h3 id="privacy-check-title" class="text-sm font-semibold">{{ t('privacyCheck.title') }}</h3>
    </div>

    <p v-if="state.kind === 'reading'" class="text-sm text-muted">{{ t('privacyCheck.reading') }}</p>

    <template v-else-if="state.kind === 'found'">
      <p class="text-sm text-muted">{{ t('privacyCheck.found') }}</p>
      <dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
        <template v-for="row in state.rows" :key="row.label">
          <dt class="text-muted">{{ t(row.label) }}</dt>
          <dd class="break-words">{{ valueOf(row) }}</dd>
        </template>
      </dl>
      <UCheckbox v-model="remove" :label="t('privacyCheck.removeFound')" :disabled="disabled" />
    </template>

    <template v-else-if="state.kind === 'none'">
      <p class="text-sm text-muted">{{ t('privacyCheck.none') }}</p>
      <UCheckbox v-model="remove" :label="t('privacyCheck.removeAny')" :disabled="disabled" />
    </template>

    <p v-else class="text-sm text-muted">{{ t('privacyCheck.avif') }}</p>
  </section>
</template>
