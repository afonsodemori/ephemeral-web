<script setup lang="ts">
  import type { FormSubmitEvent } from '@nuxt/ui';
  import { byteLength, PASTE_MAX_BYTES, pasteSchema, type PasteInput } from '#shared/schemas/paste';
  import { DEFAULT_EXPIRY, type ExpiryChoice } from '#shared/utils/expiry';
  import { CUSTOM_KEY_TAKEN_MESSAGE } from '#shared/utils/keys';

  interface CreatedPaste {
    key: string;
    protected: boolean;
  }

  const props = defineProps<{ isAdmin: boolean }>();

  const form = ref<{
    content: string;
    markdown: boolean;
    expiry: ExpiryChoice;
    expiresAt?: string;
    customKey?: string;
    password?: string;
  }>({
    content: '',
    markdown: false,
    expiry: DEFAULT_EXPIRY,
  });

  const formRef = useTemplateRef('formRef');
  const createdItem = useCreatedItem();
  const loading = ref(false);
  const error = ref<string | null>(null);

  const size = computed(() => byteLength(form.value.content));
  const tooLarge = computed(() => size.value > PASTE_MAX_BYTES);
  const formatKb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;

  async function onSubmit(event: FormSubmitEvent<PasteInput>) {
    loading.value = true;
    error.value = null;

    let created: CreatedPaste;
    try {
      created = await $fetch<CreatedPaste>('/api/pastes', { method: 'POST', body: event.data });
    } catch (e) {
      loading.value = false;
      // A taken key marks the key field, and the form keeps what was typed.
      if ((e as { statusCode?: number }).statusCode === 409) {
        formRef.value?.setErrors([{ name: 'customKey', message: CUSTOM_KEY_TAKEN_MESSAGE }], 'customKey');
        return;
      }
      error.value = errorMessage(e);
      return;
    }

    // Its page shows the password once (#100). The button stays busy until the page opens.
    createdItem.value = { key: created.key, password: created.protected ? (event.data.password ?? null) : null };
    await navigateTo(`/view/${encodeURIComponent(created.key)}`);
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
      <!-- Rendered on the user-content host only (#102): the app shows it as escaped text. -->
      <UCheckbox
        v-model="form.markdown"
        label="Markdown"
        description="Adds a Preview button that shows it formatted."
      />
      <ExpiryField v-model:expiry="form.expiry" v-model:expires-at="form.expiresAt" :is-admin="isAdmin" />
      <CustomKeyField v-model:custom-key="form.customKey" :is-admin="isAdmin" />
      <PasswordField v-model:password="form.password" />
      <div>
        <UButton type="submit" :loading="loading" :disabled="tooLarge" label="Create paste" />
      </div>
    </UForm>

    <UAlert v-if="error" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="error" />
  </div>
</template>
