<script setup lang="ts">
  interface Paste {
    key: string;
    content: string;
    createdAt: string;
    expiresAt: string | null;
  }

  type CopyTarget = 'text' | 'link';

  const route = useRoute();
  const key = String(route.params.key);
  const config = useRuntimeConfig().public;

  // A generic preview: never the paste's text or key.
  useSeoMeta({
    title: 'Paste · Ephemeral',
    ogTitle: 'Paste · Ephemeral',
    ogDescription: 'A text paste shared with Ephemeral.',
    robots: 'noindex, nofollow',
  });

  const { data, error } = await useFetch<Paste>(`/api/pastes/${encodeURIComponent(key)}`);

  const status = computed(() => error.value?.statusCode);

  // Send the real status with the SSR response, not a 200 with an error message.
  if (import.meta.server && status.value) {
    setResponseStatus(useRequestEvent()!, status.value);
  }

  const gone = computed(() => {
    if (status.value === 404) {
      return { title: "This paste doesn't exist", description: 'Pastes on Ephemeral expire.' };
    }
    if (status.value === 410) {
      return {
        title: 'This paste has expired or was removed',
        description: 'Pastes on Ephemeral expire.',
      };
    }
    return { title: 'Something went wrong', description: 'The paste could not be loaded. Try again later.' };
  });

  const shortUrl = shortUrlFor(config, key);
  const copied = ref<CopyTarget | null>(null);

  async function copy(target: CopyTarget) {
    if (!data.value) return;
    await navigator.clipboard.writeText(target === 'text' ? data.value.content : shortUrl);
    copied.value = target;
    setTimeout(() => {
      if (copied.value === target) copied.value = null;
    }, 2000);
  }
</script>

<template>
  <UContainer class="py-12">
    <div v-if="data" class="space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <p v-if="!data.expiresAt" class="text-sm text-muted">Never expires</p>
        <p v-else class="text-sm text-muted">
          Expires
          <UTooltip>
            <NuxtTime :datetime="data.expiresAt" relative class="underline decoration-dotted" />
            <template #content>
              <NuxtTime :datetime="data.expiresAt" date-style="medium" time-style="short" />
            </template>
          </UTooltip>
        </p>
        <div class="flex gap-2">
          <UButton
            :icon="copied === 'text' ? 'i-lucide-check' : 'i-lucide-copy'"
            :label="copied === 'text' ? 'Copied' : 'Copy text'"
            color="neutral"
            variant="outline"
            size="sm"
            @click="copy('text')"
          />
          <UButton
            :icon="copied === 'link' ? 'i-lucide-check' : 'i-lucide-link'"
            :label="copied === 'link' ? 'Copied' : 'Copy link'"
            color="neutral"
            variant="outline"
            size="sm"
            @click="copy('link')"
          />
        </div>
      </div>

      <UCard :ui="{ body: 'p-0 sm:p-0' }">
        <!-- Escaped text only. Never v-html: see CLAUDE.md (Security). -->
        <pre class="overflow-x-auto p-4 font-mono text-sm whitespace-pre-wrap">{{ data.content }}</pre>
      </UCard>

      <p class="text-sm">
        <ULink :to="{ path: '/report', query: { key } }" class="text-muted hover:text-default">Report this paste</ULink>
      </p>
    </div>

    <UPageHero
      v-else
      :title="gone.title"
      :description="gone.description"
      :links="[{ label: 'Go to Ephemeral', to: '/', color: 'neutral', variant: 'outline' }]"
    />
  </UContainer>
</template>
