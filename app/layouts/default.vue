<script setup lang="ts">
  const { loggedIn, user, clear } = useUserSession();

  async function signOut() {
    await clear();
    await navigateTo('/');
  }

  const footerLinks = [
    { label: 'Terms', to: '/terms' },
    { label: 'Privacy', to: '/privacy' },
    { label: 'Report abuse', to: '/report' },
  ];
</script>

<template>
  <div class="flex min-h-dvh flex-col">
    <!-- Full-height column: UMain's own min-height (viewport minus header) would push the footer below the fold. -->
    <!-- Keep title: UHeader builds the link's aria-label from the slot's text, and a component has none. -->
    <UHeader title="Ephemeral" to="/">
      <template #title>
        <AppLogo wordmark class="text-primary" />
      </template>

      <template #right>
        <div v-if="loggedIn && user" class="flex items-center gap-3">
          <UUser :name="user.login" :avatar="{ src: user.avatarUrl ?? undefined, alt: user.login }" size="sm" />
          <UButton icon="i-lucide-log-out" label="Sign out" color="neutral" variant="ghost" @click="signOut" />
        </div>
        <UButton v-else to="/auth/github" external icon="i-lucide-github" label="Sign in with GitHub" color="neutral" />
      </template>
    </UHeader>

    <UMain class="min-h-0 flex-1">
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
