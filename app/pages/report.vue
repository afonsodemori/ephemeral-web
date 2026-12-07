<script setup lang="ts">
  import type { FormSubmitEvent } from '@nuxt/ui';
  import {
    REPORT_DETAILS_MAX,
    REPORT_HONEYPOT_FIELD,
    reportSchema,
    type ReportData,
    type ReportReason,
  } from '#shared/schemas/report';

  const { t } = useI18n();
  const { errorMessage, translateError } = useErrorMessage();
  const schema = translatedSchema(reportSchema, translateError);

  useSeoMeta({
    title: () => t('report.seo.title'),
    description: () => t('report.seo.description'),
    ogTitle: () => t('report.seo.title'),
    ogDescription: () => t('report.seo.description'),
  });

  const route = useRoute();
  const initialKey = typeof route.query.key === 'string' ? route.query.key : '';

  const REASONS: ReportReason[] = ['phishing', 'malware', 'spam', 'illegal', 'copyright', 'other'];
  const reasons = computed(() => REASONS.map((value) => ({ label: t(`report.reasons.${value}`), value })));

  function emptyForm() {
    return {
      itemKey: initialKey,
      reason: undefined as ReportReason | undefined,
      details: '',
      reporterEmail: '',
      [REPORT_HONEYPOT_FIELD]: '',
    };
  }

  const form = ref(emptyForm());
  const loading = ref(false);
  const error = ref<string | null>(null);
  const sent = ref(false);

  async function onSubmit(event: FormSubmitEvent<ReportData>) {
    loading.value = true;
    error.value = null;

    try {
      // The raw state, so the honeypot field reaches the server.
      await $fetch('/api/reports', { method: 'POST', body: { ...form.value, ...event.data } });
      sent.value = true;
    } catch (e) {
      // Too many reports (429) and an invalid report (400) come with their codes, translated.
      error.value = errorMessage(e, { default: t('report.errors.generic') });
    } finally {
      loading.value = false;
    }
  }

  function reset() {
    form.value = { ...emptyForm(), itemKey: '' };
    sent.value = false;
    error.value = null;
  }
</script>

<template>
  <UContainer class="max-w-2xl py-12">
    <UPageHeader :title="t('report.title')" :description="t('report.description')" />

    <div class="mt-8 space-y-6">
      <UCard v-if="sent">
        <div class="space-y-3">
          <p class="font-semibold text-highlighted">{{ t('report.received') }}</p>
          <i18n-t keypath="report.reviewed" tag="p" scope="global" class="text-sm text-muted">
            <template #terms>
              <NuxtLink to="/terms" class="text-primary underline">{{ t('report.termsOfUse') }}</NuxtLink>
            </template>
          </i18n-t>
          <UButton :label="t('report.another')" color="neutral" variant="outline" @click="reset" />
        </div>
      </UCard>

      <UForm v-else :schema="schema" :state="form" class="flex flex-col gap-4" @submit="onSubmit">
        <UFormField name="itemKey" :label="t('report.itemKey')" required>
          <UInput v-model="form.itemKey" placeholder="https://fns.fyi/abc1234" class="w-full" />
        </UFormField>

        <UFormField name="reason" :label="t('report.reason')" required>
          <USelect v-model="form.reason" :items="reasons" :placeholder="t('report.reasonPlaceholder')" class="w-full" />
        </UFormField>

        <UFormField name="details" :label="t('report.details')" required>
          <UTextarea
            v-model="form.details"
            :rows="5"
            :maxrows="15"
            autoresize
            :placeholder="t('report.detailsPlaceholder')"
            class="w-full"
          />
          <template #hint>
            <span :class="form.details.length > REPORT_DETAILS_MAX ? 'text-error' : 'text-muted'">
              {{ form.details.length }} / {{ REPORT_DETAILS_MAX }}
            </span>
          </template>
        </UFormField>

        <UFormField name="reporterEmail" :label="t('report.email')" :help="t('report.emailHelp')">
          <UInput v-model="form.reporterEmail" type="email" autocomplete="email" class="w-full" />
        </UFormField>

        <!-- Honeypot: hidden from people and screen readers, filled in by naive bots. Never translated: no one reads it. -->
        <div aria-hidden="true" class="absolute -left-[9999px] h-px w-px overflow-hidden">
          <label :for="REPORT_HONEYPOT_FIELD">Website</label>
          <UInput
            :id="REPORT_HONEYPOT_FIELD"
            v-model="form[REPORT_HONEYPOT_FIELD]"
            :name="REPORT_HONEYPOT_FIELD"
            type="text"
            tabindex="-1"
            autocomplete="off"
          />
        </div>

        <UAlert v-if="error" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="error" />

        <div>
          <UButton type="submit" :loading="loading" :label="t('report.send')" />
        </div>
      </UForm>

      <i18n-t keypath="report.writeTo" tag="p" scope="global" class="text-sm text-muted">
        <template #email>
          <a :href="`mailto:${legal.abuseEmail}`" class="text-primary underline">{{ legal.abuseEmail }}</a>
        </template>
      </i18n-t>
    </div>
  </UContainer>
</template>
