<script setup lang="ts">
  import type { FormSubmitEvent } from '@nuxt/ui';
  import { byteLength, PASTE_MAX_BYTES, pasteSchema, type PasteInput } from '#shared/schemas/paste';
  import { DEFAULT_EXPIRY, type ExpiryChoice } from '#shared/utils/expiry';

  interface CreatedPaste {
    key: string;
    shortUrl: string;
    viewUrl: string;
    expiresAt: string | null;
  }

  type CopyField = 'shortUrl' | 'viewUrl';

  const props = defineProps<{ isAdmin: boolean }>();
  const emit = defineEmits<{ created: [] }>();

  const form = ref<{ content: string; expiry: ExpiryChoice; expiresAt?: string }>({
    content: '',
    expiry: DEFAULT_EXPIRY,
  });

  const loading = ref(false);
  const error = ref<string | null>(null);
  const created = ref<CreatedPaste | null>(null);
  const copied = ref<CopyField | null>(null);

  const size = computed(() => byteLength(form.value.content));
  const tooLarge = computed(() => size.value > PASTE_MAX_BYTES);
  const formatKb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;

  async function onSubmit(event: FormSubmitEvent<PasteInput>) {
    loading.value = true;
    error.value = null;
    created.value = null;

    try {
      created.value = await $fetch<CreatedPaste>('/api/pastes', { method: 'POST', body: event.data });
      emit('created');
      form.value.content = '';
      copied.value = null;
    } catch (e) {
      error.value = errorMessage(e);
    } finally {
      loading.value = false;
    }
  }

  function errorMessage(e: unknown): string {
    const err = e as { statusCode?: number; data?: { message?: string } };
    if (err.statusCode === 429) return err.data?.message ?? 'Quota reached. Try again later.';
    if (err.statusCode === 413) return 'This paste is too large.';
    if (err.statusCode === 400) return err.data?.message ?? 'This paste is empty or too large.';
    if (err.statusCode === 401) return 'Your session has expired. Sign in again.';
    if (err.statusCode === 403) return err.data?.message ?? 'Not allowed.';
    return 'Something went wrong. Try again.';
  }

  async function copy(field: CopyField) {
    if (!created.value) return;
    await navigator.clipboard.writeText(created.value[field]);
    copied.value = field;
    setTimeout(() => {
      if (copied.value === field) copied.value = null;
    }, 2000);
  }
</script>

<template>
  <div class="space-y-4">
    <UForm
      :schema="pasteSchema"
      :validate="(state) => validateExpiry(state, props.isAdmin)"
      :state="form"
      class="flex flex-col gap-3"
      @submit="onSubmit"
    >
      <UFormField name="content">
        <UTextarea
          v-model="form.content"
          :rows="10"
          :maxrows="30"
          autoresize
          placeholder="Paste your text here"
          class="w-full"
          :ui="{ base: 'font-mono text-sm' }"
        />
        <template #hint>
          <span :class="tooLarge ? 'text-error' : 'text-muted'">
            {{ formatKb(size) }} / {{ formatKb(PASTE_MAX_BYTES) }}
          </span>
        </template>
      </UFormField>
      <ExpiryField v-model:expiry="form.expiry" v-model:expires-at="form.expiresAt" :is-admin="isAdmin" />
      <div>
        <UButton type="submit" :loading="loading" :disabled="tooLarge" label="Create paste" />
      </div>
    </UForm>

    <UAlert v-if="error" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="error" />

    <UCard v-if="created">
      <dl class="space-y-2">
        <div v-for="field in ['shortUrl', 'viewUrl'] as const" :key="field" class="flex items-center gap-2">
          <dt class="w-20 shrink-0 text-sm text-muted">{{ field === 'shortUrl' ? 'Short URL' : 'View URL' }}</dt>
          <dd class="flex min-w-0 items-center gap-2">
            <ULink :to="created[field]" external target="_blank" class="truncate font-mono text-primary">
              {{ created[field] }}
            </ULink>
            <UButton
              :icon="copied === field ? 'i-lucide-check' : 'i-lucide-copy'"
              :aria-label="copied === field ? 'Copied' : `Copy ${field === 'shortUrl' ? 'short' : 'view'} URL`"
              color="neutral"
              variant="ghost"
              size="sm"
              @click="copy(field)"
            />
          </dd>
        </div>
      </dl>
      <p class="mt-2 text-sm text-muted">
        {{ created.expiresAt ? `Expires ${new Date(created.expiresAt).toLocaleString()}` : 'Never expires' }}
      </p>
    </UCard>
  </div>
</template>
