<script setup lang="ts">
  import { generatePassword, PASSWORD_MAX } from '#shared/utils/password';

  // "Password protect" checkbox for the create forms. When checked, an editable
  // field prefilled with a generated password. `undefined` means not protected,
  // so a hidden field is never validated or sent.

  const password = defineModel<string | undefined>('password');
  /** A line added to the field's help, such as how long a file's unlocked address works. */
  const props = defineProps<{ note?: string }>();

  const NOT_ENCRYPTED = 'The content is not encrypted. The password only controls who can open it.';
  const help = computed(() => (props.note ? `${NOT_ENCRYPTED} ${props.note}` : NOT_ENCRYPTED));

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
    <UCheckbox v-model="enabled" label="Password protect" />

    <template v-if="password !== undefined">
      <UFormField name="password" label="Password" :help="help">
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
              :aria-label="copied ? 'Copied' : 'Copy password'"
              color="neutral"
              variant="link"
              size="sm"
              @click="copy"
            />
          </template>
        </UInput>
      </UFormField>
      <UAlert
        color="warning"
        variant="subtle"
        icon="i-lucide-triangle-alert"
        title="There's no way to recover this password if you lose it. Copy it before you create."
      />
    </template>
  </div>
</template>
