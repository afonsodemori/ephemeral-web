<script setup lang="ts">
  import type { FormError } from '@nuxt/ui';
  import { z } from 'zod';
  import { blobSource, metadataRows, readMediaMetadata } from '#shared/media-metadata';
  import { customKeyField } from '#shared/schemas/custom-key';
  import { expiryFields, requireCustomExpiry } from '#shared/schemas/expiry';
  import { passwordField } from '#shared/schemas/password';
  import { DEFAULT_EXPIRY, type ExpiryChoice } from '#shared/utils/expiry';
  import {
    capFor,
    EXECUTABLE_ZIP_MESSAGE,
    FILE_ACCEPT,
    fileClassFor,
    formatBytes,
    MAX_FILE_BYTES,
    UNREADABLE_AUDIO_MESSAGE,
    UNREADABLE_IMAGE_MESSAGE,
    UNREADABLE_VIDEO_MESSAGE,
  } from '#shared/utils/files';
  import { CUSTOM_KEY_TAKEN_MESSAGE } from '#shared/utils/keys';
  import type { PrivacyCheckState } from './MetadataPrivacyCheck.vue';

  // Two steps, as docs/specs/files.md (Upload protocol) describes: POST /api/files
  // checks the metadata and reserves the key, then PATCH requests send the bytes in chunks,
  // with progress, resuming after a network error. Cancel deletes the pending upload.
  // The server checks the role, the type and the size again: the checks here are hints.

  /** What the last chunk answers, of which the form needs only these. */
  interface CreatedFile {
    key: string;
    protected: boolean;
  }

  /** The expiry, key and password fields, checked the same way as on the server. The file is checked in `validate`. */
  const metadataSchema = z
    .object({ customKey: customKeyField.optional(), password: passwordField.optional(), ...expiryFields })
    .superRefine(requireCustomExpiry);

  const props = defineProps<{ isAdmin: boolean }>();
  const { t, locale } = useI18n();

  /** The bearer-token trade-off of a signed content URL (CONTENT_URL_TTL_SECONDS on the server). */
  const protectedFileNote = computed(() => t('fileForm.protectedNote'));

  const form = ref<{
    file: File | null;
    expiry: ExpiryChoice;
    expiresAt?: string;
    customKey?: string;
    password?: string;
  }>({
    file: null,
    expiry: DEFAULT_EXPIRY,
  });

  const formRef = useTemplateRef('formRef');
  const loading = ref(false);
  /** 0 to 1 while the bytes are being sent, null otherwise. */
  const progress = ref<number | null>(null);
  /** True while waiting to retry after a network or server error. */
  const retrying = ref(false);
  const error = ref<string | null>(null);
  const createdItem = useCreatedItem();
  let controller: AbortController | null = null;

  // The browser's type and the name only pick the cap and the icon: an unknown type gets the largest cap.
  const cap = computed(() => (form.value.file ? capFor(form.value.file.type, form.value.file.name) : null));
  const pickedIcon = computed(() =>
    fileIcon(form.value.file ? fileClassFor(form.value.file.type, form.value.file.name) : undefined),
  );
  const tooLarge = computed(() => !!form.value.file && cap.value !== null && form.value.file.size > cap.value);

  /**
   * The thumbnail of a picked image: one object URL per file, revoked when the file changes. Rendered
   * here, not by `UFileUpload`, which makes a new object URL on every render and loads it in an
   * `<img>`, whatever the type: Safari then reads the whole file each time (each progress event of an
   * upload), and a large video crashes the tab. Other types show their icon.
   */
  const previewUrl = ref<string | undefined>();
  function revokePreview() {
    if (previewUrl.value) URL.revokeObjectURL(previewUrl.value);
    previewUrl.value = undefined;
  }
  watch(
    () => form.value.file,
    (file) => {
      revokePreview();
      if (file && fileClassFor(file.type, file.name) === 'image') previewUrl.value = URL.createObjectURL(file);
    },
  );

  /**
   * The Privacy check (#96): what the picked photo, video or audio file carries, read once per
   * file from the byte ranges its format needs (never the whole of a large file). Found: removing
   * is opt-in. Nothing found, or a format this page doesn't read: removing is the default.
   * Whether a file gets a box comes from its bytes, never from the browser's type (often empty for
   * MKV, FLAC or Opus): files no format matches (PDF, text, archives) have none.
   */
  const privacyCheck = ref<PrivacyCheckState | null>(null);
  const removeMetadata = ref(true);
  /** True while the picked file is read: the Upload button waits. */
  const readingMetadata = ref(false);
  watch(
    () => form.value.file,
    async (file) => {
      privacyCheck.value = null;
      removeMetadata.value = true;
      readingMetadata.value = false;
      if (!file || file.size === 0 || file.size > MAX_FILE_BYTES) return;

      readingMetadata.value = true;
      const fileClass = fileClassFor(file.type, file.name);
      if (fileClass === 'image' || fileClass === 'video' || fileClass === 'audio') {
        privacyCheck.value = { kind: 'reading' };
      }
      const { format, metadata } = await readMediaMetadata(blobSource(file));
      if (form.value.file !== file) return; // another file was picked meanwhile
      readingMetadata.value = false;
      const rows = metadata ? metadataRows(metadata) : [];
      if (format === null) privacyCheck.value = null;
      else if (format === 'avif') privacyCheck.value = { kind: 'avif' };
      else if (rows.length > 0) privacyCheck.value = { kind: 'found', rows };
      else privacyCheck.value = { kind: 'none' };
      removeMetadata.value = rows.length === 0;
    },
  );
  /** Sent with POST /api/files: only a box's unchecked "remove" keeps the metadata. */
  const keepMetadata = computed(() => {
    const kind = privacyCheck.value?.kind;
    return kind === undefined || kind === 'avif' || !removeMetadata.value;
  });

  const tooLargeMessage = (max: number) => t('fileForm.errors.tooLarge', { size: formatBytes(max, locale.value) });

  /** "42%", "42 %": the upload's progress in the page's number format. */
  const progressLabel = computed(() => {
    if (progress.value === null) return '';
    const percent = new Intl.NumberFormat(locale.value, { style: 'percent' }).format(
      Math.round(progress.value * 100) / 100,
    );
    return t(retrying.value ? 'fileForm.retrying' : 'fileForm.uploading', { percent });
  });

  /** UForm `validate`. Reads the form directly: the file isn't part of the schema's state. */
  function validate(): FormError[] {
    const state = form.value;
    const errors = [...validateExpiry(state, props.isAdmin), ...validateCustomKey(state, props.isAdmin)];
    if (!state.file) errors.push({ name: 'file', message: t('fileForm.errors.choose') });
    else if (state.file.size === 0) errors.push({ name: 'file', message: t('fileForm.errors.empty') });
    else if (tooLarge.value) errors.push({ name: 'file', message: tooLargeMessage(cap.value!) });
    return errors;
  }

  /** 415 messages from the server, shown as they are (#106). Any other 415 gets the list of accepted formats. */
  const SERVER_415_MESSAGES: string[] = [
    UNREADABLE_IMAGE_MESSAGE,
    UNREADABLE_VIDEO_MESSAGE,
    UNREADABLE_AUDIO_MESSAGE,
    EXECUTABLE_ZIP_MESSAGE,
  ];

  /** Dropped files the `accept` list leaves out. Picked files reach the server, which answers 415. */
  function onReject() {
    error.value = t('fileForm.errors.unsupported');
  }

  async function onSubmit() {
    const file = form.value.file;
    if (!file) return;
    const { expiry, expiresAt, customKey } = form.value;
    // Trimmed like the schema does on the server, so the view page shows what unlocks the file.
    const password = form.value.password?.trim();

    loading.value = true;
    error.value = null;
    controller = new AbortController();
    const { signal } = controller;

    /** The reserved key, from POST /api/files until the upload finishes: deleted on Cancel or failure. */
    let pendingKey: string | null = null;
    let created: CreatedFile | null = null;

    try {
      const { key, chunkSize } = await $fetch<{ key: string; chunkSize: number }>('/api/files', {
        method: 'POST',
        body: {
          name: file.name,
          size: file.size,
          expiry,
          expiresAt,
          customKey,
          password,
          keepMetadata: keepMetadata.value,
        },
        signal,
      });
      pendingKey = key;

      progress.value = 0;
      created = await uploadInChunks<CreatedFile>(file, key, chunkSize, {
        onProgress: (fraction) => (progress.value = fraction),
        onRetrying: (value) => (retrying.value = value),
        signal,
      });
      pendingKey = null;
    } catch (e) {
      // Cancelled, or failed for good: the form can't resume it, so tombstone the pending item and
      // delete its partial file (a 404 if the server already did). Best effort: the hourly task
      // gives up on an upload idle for 24 hours anyway.
      if (pendingKey) {
        $fetch(`/api/items/${encodeURIComponent(pendingKey)}`, { method: 'DELETE' }).catch(() => {});
      }
      if (signal.aborted) return;
      // A taken key (POST /api/files answered 409) marks the key field, and nothing is uploaded.
      if (!pendingKey && (e as { statusCode?: number }).statusCode === 409) {
        formRef.value?.setErrors([{ name: 'customKey', message: CUSTOM_KEY_TAKEN_MESSAGE }], 'customKey');
        return;
      }
      error.value = errorMessage(e, file);
    } finally {
      // Once uploaded, the button stays busy until the page opens.
      if (!created) loading.value = false;
      progress.value = null;
      retrying.value = false;
      controller = null;
    }
    if (!created) return;

    // Its page shows the password once (#100), and the video's transcoding there (#77).
    createdItem.value = { key: created.key, password: created.protected ? (password ?? null) : null };
    await navigateTo(`/view/${encodeURIComponent(created.key)}`);
  }

  function cancel() {
    controller?.abort();
  }

  onBeforeUnmount(() => {
    cancel();
    revokePreview();
  });

  /** The server's message as it is (#106 translates those), else this form's own. */
  function errorMessage(e: unknown, file: File): string {
    const err = e as { statusCode?: number; data?: { message?: string } };
    if (err.statusCode === 413) return tooLargeMessage(capFor(file.type, file.name));
    if (err.statusCode === 415) {
      const message = err.data?.message;
      return message && SERVER_415_MESSAGES.includes(message) ? message : t('fileForm.errors.unsupported');
    }
    if (err.statusCode === 507) return t('fileForm.errors.storageFull');
    if (err.statusCode === 429) return err.data?.message ?? t('common.errors.quota');
    if (err.statusCode === 400) return err.data?.message ?? t('common.errors.checkFields');
    if (err.statusCode === 401) return t('common.errors.sessionExpired');
    if (err.statusCode === 403) return err.data?.message ?? t('common.errors.notAllowed');
    return t('common.errors.generic');
  }
</script>

<template>
  <div class="space-y-4">
    <UForm
      ref="formRef"
      :schema="metadataSchema"
      :validate="validate"
      :state="form"
      class="flex flex-col gap-3"
      @submit="onSubmit"
    >
      <UFormField name="file">
        <UFileUpload
          v-model="form.file"
          :accept="FILE_ACCEPT"
          :label="t('fileForm.drop')"
          :description="t('fileForm.accepted')"
          layout="list"
          :disabled="loading"
          class="min-h-40 w-full"
          @reject="onReject"
        >
          <template #file-leading="{ file, ui }">
            <UAvatar
              :as="{ img: 'img' }"
              :src="previewUrl"
              :icon="pickedIcon"
              :alt="file.name"
              :class="ui.fileLeadingAvatar()"
            />
          </template>
          <template #file-size="{ file }">{{ formatBytes(file.size, locale) }}</template>
        </UFileUpload>
        <template v-if="form.file && cap !== null" #hint>
          <span :class="tooLarge ? 'text-error' : 'text-muted'">
            {{ formatBytes(form.file.size, locale) }} / {{ formatBytes(cap, locale) }}
          </span>
        </template>
      </UFormField>
      <MetadataPrivacyCheck
        v-if="privacyCheck"
        v-model:remove="removeMetadata"
        :state="privacyCheck"
        :disabled="loading"
      />
      <ExpiryField v-model:expiry="form.expiry" v-model:expires-at="form.expiresAt" :is-admin="isAdmin" />
      <CustomKeyField v-model:custom-key="form.customKey" :is-admin="isAdmin" />
      <PasswordField v-model:password="form.password" :note="protectedFileNote" />
      <div v-if="progress !== null" class="space-y-1">
        <UProgress :model-value="Math.round(progress * 100)" />
        <p class="text-sm text-muted">{{ progressLabel }}</p>
      </div>
      <div class="flex gap-2">
        <UButton
          type="submit"
          :loading="loading"
          :disabled="tooLarge || readingMetadata"
          :label="t('fileForm.submit')"
        />
        <UButton v-if="loading" :label="t('common.cancel')" color="neutral" variant="outline" @click="cancel" />
      </div>
    </UForm>

    <UAlert v-if="error" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="error" />
  </div>
</template>
