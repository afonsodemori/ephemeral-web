<script setup lang="ts">
  import { CUSTOM_KEY_MAX, customKeyMinLength } from '#shared/utils/keys';

  // "Custom short URL" checkbox for the create forms. When checked, a key field
  // with the short host in front. `undefined` means a random key, so a hidden
  // field is never validated or sent. Rules: shared/utils/keys.ts.

  const props = defineProps<{ isAdmin: boolean }>();
  const { t } = useI18n();
  const customKey = defineModel<string | undefined>('customKey');

  const enabled = computed({
    get: () => customKey.value !== undefined,
    set: (on) => {
      customKey.value = on ? '' : undefined;
    },
  });

  const prefix = `${new URL(useRuntimeConfig().public.shortUrl).host}/`;
  const help = computed(() => t('customKey.help', { min: customKeyMinLength(props.isAdmin), max: CUSTOM_KEY_MAX }));
</script>

<template>
  <div class="space-y-3">
    <UCheckbox v-model="enabled" :label="t('customKey.enable')" />

    <UFormField v-if="customKey !== undefined" name="customKey" :label="t('customKey.label')" :help="help">
      <UFieldGroup class="w-full sm:w-96">
        <UBadge color="neutral" variant="outline" size="lg" :label="prefix" class="font-mono" />
        <UInput
          v-model="customKey"
          autocomplete="off"
          spellcheck="false"
          autocapitalize="off"
          :maxlength="CUSTOM_KEY_MAX"
          :placeholder="t('customKey.placeholder')"
          class="w-full"
          :ui="{ base: 'font-mono' }"
        />
      </UFieldGroup>
    </UFormField>
  </div>
</template>
