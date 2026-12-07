<script setup lang="ts">
  import type { FormSubmitEvent } from '@nuxt/ui';
  import { byteLength, PASTE_MAX_BYTES, pasteSchema, type PasteInput } from '#shared/schemas/paste';
  import { DEFAULT_EXPIRY, type ExpiryChoice } from '#shared/utils/expiry';

  interface CreatedPaste {
    key: string;
    protected: boolean;
  }

  const props = defineProps<{ isAdmin: boolean }>();
  const { t, locale } = useI18n();
  const { errorMessage, translateError } = useErrorMessage();
  const schema = translatedSchema(pasteSchema, translateError);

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
        formRef.value?.setErrors(
          [{ name: 'customKey', message: translateError({ code: 'custom_key_taken' }) }],
          'customKey',
        );
        return;
      }
      // The server's code, translated; this form's own text for an error without one (a proxy's 413).
      error.value = errorMessage(e, {
        429: t('common.errors.quota'),
        413: t('pasteForm.errors.tooLarge'),
        400: t('pasteForm.errors.invalid'),
      });
      return;
    }

    // Its page shows the password once (#100). The button stays busy until the page opens.
    createdItem.value = { key: created.key, password: created.protected ? (event.data.password ?? null) : null };
    await navigateTo(`/view/${encodeURIComponent(created.key)}`);
  }
</script>

<template>
  <div class="space-y-4">
    <UForm
      ref="formRef"
      :schema="schema"
      :validate="
        (state) => [
          ...validateExpiry(state, props.isAdmin, translateError),
          ...validateCustomKey(state, props.isAdmin, translateError),
        ]
      "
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
          :placeholder="t('pasteForm.placeholder')"
          class="w-full"
          :ui="{ base: 'font-mono text-sm' }"
        />
        <template #hint>
          <span :class="tooLarge ? 'text-error' : 'text-muted'">
            {{ formatBytes(size, locale) }} / {{ formatBytes(PASTE_MAX_BYTES, locale) }}
          </span>
        </template>
      </UFormField>
      <!-- Rendered on the user-content host only (#102): the app shows it as escaped text. -->
      <UCheckbox
        v-model="form.markdown"
        :label="t('pasteForm.markdown')"
        :description="t('pasteForm.markdownDescription')"
      />
      <ExpiryField v-model:expiry="form.expiry" v-model:expires-at="form.expiresAt" :is-admin="isAdmin" />
      <CustomKeyField v-model:custom-key="form.customKey" :is-admin="isAdmin" />
      <PasswordField v-model:password="form.password" />
      <div>
        <UButton type="submit" :loading="loading" :disabled="tooLarge" :label="t('pasteForm.submit')" />
      </div>
    </UForm>

    <UAlert v-if="error" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="error" />
  </div>
</template>
