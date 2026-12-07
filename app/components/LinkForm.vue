<script setup lang="ts">
  import type { FormSubmitEvent } from '@nuxt/ui';
  import { createLinkSchema, type LinkInput } from '#shared/schemas/link';
  import { DEFAULT_EXPIRY, type ExpiryChoice } from '#shared/utils/expiry';

  interface CreatedLink {
    key: string;
    protected: boolean;
  }

  const props = defineProps<{ isAdmin: boolean }>();
  const { t } = useI18n();
  const { errorMessage, translateError } = useErrorMessage();

  const schema = translatedSchema(createLinkSchema(useRuntimeConfig().public), translateError);
  const form = ref<{ url: string; expiry: ExpiryChoice; expiresAt?: string; customKey?: string; password?: string }>({
    url: '',
    expiry: DEFAULT_EXPIRY,
  });

  const formRef = useTemplateRef('formRef');
  const createdItem = useCreatedItem();
  const loading = ref(false);
  const error = ref<string | null>(null);

  async function onSubmit(event: FormSubmitEvent<LinkInput>) {
    loading.value = true;
    error.value = null;

    let created: CreatedLink;
    try {
      created = await $fetch<CreatedLink>('/api/links', { method: 'POST', body: event.data });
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
      // The server's code, translated; this form's own text for an error without one.
      error.value = errorMessage(e, { 429: t('common.errors.quota'), 400: t('linkForm.errors.notAllowed') });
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
      <UFormField name="url">
        <UInput v-model="form.url" type="url" :placeholder="t('linkForm.urlPlaceholder')" class="w-full" />
      </UFormField>
      <ExpiryField v-model:expiry="form.expiry" v-model:expires-at="form.expiresAt" :is-admin="isAdmin" />
      <CustomKeyField v-model:custom-key="form.customKey" :is-admin="isAdmin" />
      <PasswordField v-model:password="form.password" />
      <div>
        <UButton type="submit" :loading="loading" :label="t('linkForm.submit')" />
      </div>
    </UForm>

    <UAlert v-if="error" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="error" />
  </div>
</template>
