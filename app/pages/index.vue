<script setup lang="ts">
  import { formatDurationMs } from '#shared/utils/durations';
  import { expiryPolicy, expiryRange } from '#shared/utils/expiry';

  definePageMeta({ middleware: 'guest' });

  const { t, locale } = useI18n();

  // What a signed-in user may pick, from the rules in shared/utils/expiry.ts, in the page's
  // language ("10 minutes", "7 days"): never typed into a message (docs/specs/i18n-style.md).
  const range = expiryRange(expiryPolicy(false));
  const durations = computed(() => ({
    minDuration: formatDurationMs(range.minMs, locale.value),
    maxDuration: formatDurationMs(range.maxMs, locale.value),
  }));

  useSeoMeta({
    title: () => t('index.seo.title'),
    description: () => t('index.seo.description', durations.value),
    ogTitle: () => t('index.seo.title'),
    ogDescription: () => t('index.seo.description', durations.value),
  });

  const features = computed(() => [
    {
      icon: 'i-lucide-link',
      title: t('index.features.links.title'),
      description: t('index.features.links.description'),
    },
    {
      icon: 'i-lucide-file-text',
      title: t('index.features.pastes.title'),
      description: t('index.features.pastes.description'),
    },
    {
      icon: 'i-lucide-timer',
      title: t('index.features.expiry.title'),
      description: t('index.features.expiry.description', durations.value),
    },
  ]);
</script>

<template>
  <div>
    <UPageHero :title="t('index.hero.title')" :description="t('index.hero.description', durations)">
      <template #headline>
        <AppLogo :size="96" class="text-primary" />
      </template>

      <template #footer>
        <div class="flex flex-col items-center gap-3">
          <UButton
            to="/auth/google"
            external
            icon="i-logos-google-icon"
            :label="t('layout.signInWithGoogle')"
            color="neutral"
            variant="outline"
            size="xl"
          />
          <!-- One sentence with the links in its slots, never fragments glued together. -->
          <i18n-t keypath="index.agree" tag="p" scope="global" class="text-sm text-muted">
            <template #terms>
              <NuxtLink to="/terms" class="underline hover:text-default">{{ t('index.termsOfUse') }}</NuxtLink>
            </template>
            <template #privacy>
              <NuxtLink to="/privacy" class="underline hover:text-default">{{ t('index.privacyPolicy') }}</NuxtLink>
            </template>
          </i18n-t>
        </div>
      </template>
    </UPageHero>

    <!-- No top padding: the hero's bottom padding already separates the two. -->
    <UPageSection :features="features" :ui="{ container: 'pt-0 sm:pt-0 lg:pt-0' }" />
  </div>
</template>
