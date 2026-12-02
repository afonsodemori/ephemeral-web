<script setup lang="ts">
  const footerLinks = [
    { label: 'Terms', to: '/terms' },
    { label: 'Privacy', to: '/privacy' },
    { label: 'Report abuse', to: '/report' },
  ];
</script>

<template>
  <div>
    <UHeader title="ephemeral" to="/">
      <template #right>
        <!-- Placeholder until GitHub login lands. -->
        <UButton icon="i-lucide-github" label="Sign in with GitHub" color="neutral" disabled />
      </template>
    </UHeader>

    <UMain>
      <slot />
    </UMain>

    <UFooter>
      <template #left>
        <nav class="flex gap-4 text-sm text-muted">
          <NuxtLink v-for="link in footerLinks" :key="link.to" :to="link.to" class="hover:text-default">
            {{ link.label }}
          </NuxtLink>
        </nav>
      </template>
    </UFooter>
  </div>
</template>
