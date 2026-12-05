<script setup lang="ts">
  import type { FormSubmitEvent } from '@nuxt/ui';
  import { byteLength, PASTE_MAX_BYTES, pasteSchema, type PasteInput } from '#shared/schemas/paste';
  import { DEFAULT_EXPIRY, type ExpiryChoice } from '#shared/utils/expiry';
  import { CUSTOM_KEY_TAKEN_MESSAGE } from '#shared/utils/keys';

  interface CreatedPaste {
    key: string;
    shortUrl: string;
    viewUrl: string;
    expiresAt: string | null;
    protected: boolean;
  }

  type CopyField = 'shortUrl' | 'viewUrl';

  const props = defineProps<{ isAdmin: boolean }>();
  const emit = defineEmits<{ created: [] }>();

  const form = ref<{
    content: string;
    expiry: ExpiryChoice;
    expiresAt?: string;
    customKey?: string;
    password?: string;
  }>({
    content: '',
    expiry: DEFAULT_EXPIRY,
  });

  const formRef = useTemplateRef('formRef');
  const loading = ref(false);
  const error = ref<string | null>(null);
  /** The password of the item just created: shown once in the result card. */
  const createdPassword = ref<string | null>(null);
  const passwordCopied = ref(false);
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
      createdPassword.value = event.data.password ?? null;
      passwordCopied.value = false;
      emit('created');
      form.value.content = '';
      form.value.customKey = undefined;
      form.value.password = undefined;
      copied.value = null;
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
      ref="formRef"
      :schema="pasteSchema"
      :validate="(state) => [...validateExpiry(state, props.isAdmin), ...validateCustomKey(state, props.isAdmin)]"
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
      <CustomKeyField v-model:custom-key="form.customKey" :is-admin="isAdmin" />
      <PasswordField v-model:password="form.password" />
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
      <p class="mt-2 text-sm text-muted">
        {{ created.expiresAt ? `Expires ${new Date(created.expiresAt).toLocaleString()}` : 'Never expires' }}
      </p>
    </UCard>
  </div>
</template>
