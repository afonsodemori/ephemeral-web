<script setup lang="ts">
  import type { FormSubmitEvent } from '@nuxt/ui';
  import { createLinkSchema, type LinkInput } from '#shared/schemas/link';
  import { DEFAULT_EXPIRY, type ExpiryChoice } from '#shared/utils/expiry';
  import { CUSTOM_KEY_TAKEN_MESSAGE } from '#shared/utils/keys';

  interface CreatedLink {
    key: string;
    shortUrl: string;
    expiresAt: string | null;
    protected: boolean;
  }

  const props = defineProps<{ isAdmin: boolean }>();
  const emit = defineEmits<{ created: [] }>();

  const schema = createLinkSchema(useRuntimeConfig().public);
  const form = ref<{ url: string; expiry: ExpiryChoice; expiresAt?: string; customKey?: string; password?: string }>({
    url: '',
    expiry: DEFAULT_EXPIRY,
  });

  const formRef = useTemplateRef('formRef');
  const loading = ref(false);
  const error = ref<string | null>(null);
  /** The password of the item just created: shown once in the result card. */
  const createdPassword = ref<string | null>(null);
  const passwordCopied = ref(false);
  const created = ref<CreatedLink | null>(null);
  const copied = ref(false);

  async function onSubmit(event: FormSubmitEvent<LinkInput>) {
    loading.value = true;
    error.value = null;
    created.value = null;

    try {
      created.value = await $fetch<CreatedLink>('/api/links', { method: 'POST', body: event.data });
      createdPassword.value = event.data.password ?? null;
      passwordCopied.value = false;
      emit('created');
      form.value.url = '';
      form.value.customKey = undefined;
      form.value.password = undefined;
      copied.value = false;
    } catch (e) {
      // A taken key marks the key field, and the form keeps what was typed.
      if ((e as { statusCode?: number }).statusCode === 409) {
        formRef.value?.setErrors([{ name: 'customKey', message: CUSTOM_KEY_TAKEN_MESSAGE }], 'customKey');
        return;
      }
      error.value = errorMessage(e);
    } finally {
      loading.value = false;
    }
  }

  async function copyPassword() {
    if (!createdPassword.value) return;
    await navigator.clipboard.writeText(createdPassword.value);
    passwordCopied.value = true;
    setTimeout(() => (passwordCopied.value = false), 2000);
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
      ref="formRef"
      :schema="schema"
      :validate="(state) => [...validateExpiry(state, props.isAdmin), ...validateCustomKey(state, props.isAdmin)]"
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
      <CustomKeyField v-model:custom-key="form.customKey" :is-admin="isAdmin" />
      <PasswordField v-model:password="form.password" />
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
      <div v-if="created.protected && createdPassword" class="mt-2 space-y-1">
        <div class="flex items-center gap-2">
          <span class="text-sm text-muted">Password</span>
          <span class="font-mono text-sm">{{ createdPassword }}</span>
          <UButton
            :icon="passwordCopied ? 'i-lucide-check' : 'i-lucide-copy'"
            :aria-label="passwordCopied ? 'Copied' : 'Copy password'"
            color="neutral"
            variant="ghost"
            size="sm"
            @click="copyPassword"
          />
        </div>
        <p class="text-xs text-muted">It won't be shown again.</p>
      </div>
      <p class="mt-1 text-sm text-muted">
        {{ created.expiresAt ? `Expires ${new Date(created.expiresAt).toLocaleString()}` : 'Never expires' }}
      </p>
    </UCard>
  </div>
</template>
