<script setup lang="ts">
  definePageMeta({ middleware: 'guest' });

  const title = 'Ephemeral: short links and pastes that expire';
  const description =
    'Shorten a link or share a text paste that expires when you choose, within 7 days. Sign in with Google to create.';
  useSeoMeta({ title, description, ogTitle: title, ogDescription: description });

  const features = [
    {
      icon: 'i-lucide-link',
      title: 'Short links',
      description: 'Turn a long URL into a short one that is easy to share.',
    },
    {
      icon: 'i-lucide-file-text',
      title: 'Text pastes',
      description: 'Share a snippet of plain text through a short link.',
    },
    {
      icon: 'i-lucide-timer',
      title: 'Everything expires',
      description: 'Choose when links and pastes stop working: from 10 minutes to 7 days.',
    },
  ];
</script>

<template>
  <div>
    <UPageHero
      title="Short links and pastes that expire"
      description="Shorten a link or share a text paste. You choose when it's gone, within 7 days. Sign in with Google to create one."
    >
      <template #headline>
        <AppLogo :size="96" class="text-primary" />
      </template>

      <template #footer>
        <div class="flex flex-col items-center gap-3">
          <UButton
            to="/auth/google"
            external
            icon="i-logos-google-icon"
            label="Sign in with Google"
            color="neutral"
            variant="outline"
            size="xl"
          />
          <!-- prettier-ignore: on its own line, the period would render with a space before it. -->
          <!-- prettier-ignore -->
          <p class="text-sm text-muted">
            By signing in you agree to the
            <NuxtLink to="/terms" class="underline hover:text-default">Terms of Use</NuxtLink>
            and
            <NuxtLink to="/privacy" class="underline hover:text-default">Privacy Policy</NuxtLink>.
          </p>
        </div>
      </template>
    </UPageHero>

    <!-- No top padding: the hero's bottom padding already separates the two. -->
    <UPageSection :features="features" :ui="{ container: 'pt-0 sm:pt-0 lg:pt-0' }" />
  </div>
</template>
