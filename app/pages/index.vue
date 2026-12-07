<script setup lang="ts">
  definePageMeta({ middleware: 'guest' });

  const { t } = useI18n();

  useSeoMeta({
    title: () => t('index.seo.title'),
    description: () => t('index.seo.description'),
    ogTitle: () => t('index.seo.title'),
    ogDescription: () => t('index.seo.description'),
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
      description: t('index.features.expiry.description'),
    },
  ]);
</script>

<template>
  <div>
    <UPageHero :title="t('index.hero.title')" :description="t('index.hero.description')">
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
