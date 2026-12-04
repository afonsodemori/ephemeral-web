<script setup lang="ts">
  import type { DropdownMenuItem } from '@nuxt/ui';

  const { loggedIn, user, clear } = useUserSession();

  async function signOut() {
    await clear();
    await navigateTo('/');
  }

  // Account actions live in one menu, so the header stays narrow on small screens and new entries have a home.
  const accountItems = computed<DropdownMenuItem[][]>(() => {
    if (!user.value) return [];
    return [
      // The public account number: what users quote in a privacy request. No name is stored.
      [
        {
          label: `Account ${user.value.publicId}`,
          type: 'label',
          avatar: { src: user.value.avatarUrl ?? undefined, alt: '' },
        },
      ],
      [{ label: 'Sign out', icon: 'i-lucide-log-out', onSelect: signOut }],
    ];
  });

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
    <!-- No mobile toggle: the header has no menu body to open. -->
    <UHeader title="Ephemeral" to="/" :toggle="false">
      <template #title>
        <AppLogo wordmark class="text-primary" />
      </template>

      <template #right>
        <UDropdownMenu v-if="loggedIn && user" :items="accountItems" :content="{ align: 'end' }">
          <UButton color="neutral" variant="ghost" aria-label="Account menu" data-testid="account-menu">
            <UAvatar :src="user.avatarUrl ?? undefined" alt="" size="sm" icon="i-lucide-user" />
          </UButton>
        </UDropdownMenu>
        <UButton v-else to="/auth/google" external icon="i-logos-google-icon" color="neutral" variant="outline">
          <span class="sm:hidden">Sign in</span>
          <span class="hidden sm:inline">Sign in with Google</span>
        </UButton>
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
