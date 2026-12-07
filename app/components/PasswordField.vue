<script setup lang="ts">
  import { generatePassword, PASSWORD_MAX } from '#shared/utils/password';

  // "Password protect" checkbox for the create forms. When checked, an editable
  // field prefilled with a generated password. `undefined` means not protected,
  // so a hidden field is never validated or sent. No warning to copy it first:
  // the new item's page shows it once (#100).

  const password = defineModel<string | undefined>('password');
  /** A line added to the field's help, such as how long a file's unlocked address works. */
  const props = defineProps<{ note?: string }>();
  const { t } = useI18n();

  // Two whole sentences side by side: the note is translated by the form that passes it.
  const help = computed(() => {
    const notEncrypted = t('passwordField.notEncrypted');
    return props.note ? `${notEncrypted} ${props.note}` : notEncrypted;
  });

  const enabled = computed({
    get: () => password.value !== undefined,
    set: (on) => {
      password.value = on ? generatePassword() : undefined;
    },
  });

  const copied = ref(false);

  async function copy() {
    if (!password.value) return;
    await navigator.clipboard.writeText(password.value);
    copied.value = true;
    setTimeout(() => (copied.value = false), 2000);
  }
</script>

<template>
  <div class="space-y-3">
    <UCheckbox v-model="enabled" :label="t('passwordField.enable')" />

    <template v-if="password !== undefined">
      <UFormField name="password" :label="t('common.password')" :help="help">
        <UInput
          v-model="password"
          type="text"
          autocomplete="off"
          spellcheck="false"
          :maxlength="PASSWORD_MAX"
          class="w-full sm:w-80"
          :ui="{ base: 'font-mono', trailing: 'pe-1' }"
        >
          <template #trailing>
            <UButton
              :icon="copied ? 'i-lucide-check' : 'i-lucide-copy'"
              :aria-label="copied ? t('common.copied') : t('common.copyPassword')"
              color="neutral"
              variant="link"
              size="sm"
              @click="copy"
            />
          </template>
        </UInput>
      </UFormField>
    </template>
  </div>
</template>
