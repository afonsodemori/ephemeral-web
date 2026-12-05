<script setup lang="ts">
  import type { FormSubmitEvent } from '@nuxt/ui';
  import { createLinkSchema, type LinkInput } from '#shared/schemas/link';
  import { DEFAULT_EXPIRY, type ExpiryChoice } from '#shared/utils/expiry';

  interface CreatedLink {
    key: string;
    shortUrl: string;
    expiresAt: string | null;
  }

  const props = defineProps<{ isAdmin: boolean }>();
  const emit = defineEmits<{ created: [] }>();

  const schema = createLinkSchema(useRuntimeConfig().public);
  const form = ref<{ url: string; expiry: ExpiryChoice; expiresAt?: string }>({ url: '', expiry: DEFAULT_EXPIRY });

  const loading = ref(false);
  const error = ref<string | null>(null);
  const created = ref<CreatedLink | null>(null);
  const copied = ref(false);

  async function onSubmit(event: FormSubmitEvent<LinkInput>) {
    loading.value = true;
    error.value = null;
    created.value = null;

    try {
      created.value = await $fetch<CreatedLink>('/api/links', { method: 'POST', body: event.data });
      emit('created');
      form.value.url = '';
      copied.value = false;
    } catch (e) {
      error.value = errorMessage(e);
    } finally {
      loading.value = false;
    }
  }

  function errorMessage(e: unknown): string {
    const err = e as { statusCode?: number; data?: { message?: string } };
    if (err.statusCode === 429) return err.data?.message ?? 'Quota reached. Try again later.';
    if (err.statusCode === 400) return err.data?.message ?? 'This URL is not allowed.';
    if (err.statusCode === 401) return 'Your session has expired. Sign in again.';
    if (err.statusCode === 403) return err.data?.message ?? 'Not allowed.';
    return 'Something went wrong. Try again.';
  }

  async function copy() {
    if (!created.value) return;
    await navigator.clipboard.writeText(created.value.shortUrl);
    copied.value = true;
    setTimeout(() => (copied.value = false), 2000);
  }
</script>

<template>
  <div class="space-y-4">
    <UForm
      :schema="schema"
      :validate="(state) => validateExpiry(state, props.isAdmin)"
      :state="form"
      class="flex flex-col gap-3"
      @submit="onSubmit"
    >
      <div class="flex flex-col gap-3 sm:flex-row sm:items-start">
        <UFormField name="url" class="flex-1">
          <UInput v-model="form.url" type="url" placeholder="https://example.com/a/long/url" class="w-full" />
        </UFormField>
        <UButton type="submit" :loading="loading" label="Shorten" />
      </div>
      <ExpiryField v-model:expiry="form.expiry" v-model:expires-at="form.expiresAt" :is-admin="isAdmin" />
    </UForm>

    <UAlert v-if="error" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="error" />

    <UCard v-if="created">
      <div class="flex items-center gap-2">
        <ULink :to="created.shortUrl" external target="_blank" class="font-mono text-primary">
          {{ created.shortUrl }}
        </ULink>
        <UButton
          :icon="copied ? 'i-lucide-check' : 'i-lucide-copy'"
          :aria-label="copied ? 'Copied' : 'Copy short URL'"
          color="neutral"
          variant="ghost"
          size="sm"
          @click="copy"
        />
      </div>
      <p class="mt-1 text-sm text-muted">
        {{ created.expiresAt ? `Expires ${new Date(created.expiresAt).toLocaleString()}` : 'Never expires' }}
      </p>
    </UCard>
  </div>
</template>
