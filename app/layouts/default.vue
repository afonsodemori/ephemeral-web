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

  const year = new Date().getFullYear();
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
        <div class="flex flex-col items-center gap-2 text-sm text-muted sm:flex-row sm:gap-4">
          <p>
            © {{ year }}
            <NuxtLink to="https://afonso.dev" target="_blank" class="underline hover:text-default">
              Afonso de Mori
            </NuxtLink>
          </p>
          —
          <nav class="flex gap-4">
            <NuxtLink v-for="link in footerLinks" :key="link.to" :to="link.to" class="hover:text-default">
              {{ link.label }}
            </NuxtLink>
          </nav>
        </div>
      </template>
    </UFooter>
  </div>
</template>
