<script setup lang="ts">
  import type { FormSubmitEvent } from '@nuxt/ui';
  import {
    REPORT_DETAILS_MAX,
    REPORT_HONEYPOT_FIELD,
    reportSchema,
    type ReportData,
    type ReportReason,
  } from '#shared/schemas/report';

  const title = 'Report abuse · Ephemeral';
  const description =
    'Report a short link, paste or file on Ephemeral that is used for phishing, malware, spam or other abuse.';
  useSeoMeta({ title, description, ogTitle: title, ogDescription: description });

  const route = useRoute();
  const initialKey = typeof route.query.key === 'string' ? route.query.key : '';

  const reasons: { label: string; value: ReportReason }[] = [
    { label: 'Phishing or scam', value: 'phishing' },
    { label: 'Malware', value: 'malware' },
    { label: 'Spam', value: 'spam' },
    { label: 'Illegal content', value: 'illegal' },
    { label: 'Copyright or other rights', value: 'copyright' },
    { label: 'Something else', value: 'other' },
  ];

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
      const err = e as { statusCode?: number };
      if (err.statusCode === 429) error.value = 'Too many reports from your network. Try again in an hour.';
      else if (err.statusCode === 400) error.value = 'Check the fields and try again.';
      else error.value = 'Something went wrong. Try again, or write to the address below.';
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
    <UPageHeader
      title="Report abuse"
      description="Tell us about a short link, paste or file used for phishing, malware, spam or other abuse. You don't need an account."
    />

    <div class="mt-8 space-y-6">
      <UCard v-if="sent">
        <div class="space-y-3">
          <p class="font-semibold text-highlighted">Report received. Thank you.</p>
          <p class="text-sm text-muted">
            The operator reviews every report and disables content that breaks the
            <NuxtLink to="/terms" class="text-primary underline">Terms of Use</NuxtLink>
            .
          </p>
          <UButton label="Report something else" color="neutral" variant="outline" @click="reset" />
        </div>
      </UCard>

      <UForm v-else :schema="reportSchema" :state="form" class="flex flex-col gap-4" @submit="onSubmit">
        <UFormField name="itemKey" label="Short URL or key" required>
          <UInput v-model="form.itemKey" placeholder="https://fns.fyi/abc1234" class="w-full" />
        </UFormField>

        <UFormField name="reason" label="Reason" required>
          <USelect v-model="form.reason" :items="reasons" placeholder="Choose a reason" class="w-full" />
        </UFormField>

        <UFormField name="details" label="Details" required>
          <UTextarea
            v-model="form.details"
            :rows="5"
            :maxrows="15"
            autoresize
            placeholder="What is wrong with it? For phishing, which site does it imitate?"
            class="w-full"
          />
          <template #hint>
            <span :class="form.details.length > REPORT_DETAILS_MAX ? 'text-error' : 'text-muted'">
              {{ form.details.length }} / {{ REPORT_DETAILS_MAX }}
            </span>
          </template>
        </UFormField>

        <UFormField
          name="reporterEmail"
          label="Your email (optional)"
          help="Only if you want to be contacted about this report."
        >
          <UInput v-model="form.reporterEmail" type="email" autocomplete="email" class="w-full" />
        </UFormField>

        <!-- Honeypot: hidden from people and screen readers, filled in by naive bots. -->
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
          <UButton type="submit" :loading="loading" label="Send report" />
        </div>
      </UForm>

      <p class="text-sm text-muted">
        You can also write to
        <a :href="`mailto:${legal.abuseEmail}`" class="text-primary underline">{{ legal.abuseEmail }}</a>
        with the short URL and the reason.
      </p>
    </div>
  </UContainer>
</template>
