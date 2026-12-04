import { createError, sendRedirect } from 'nuxt/server';

// GitHub OAuth callback. No scopes: public profile only, no email.
export default defineOAuthGitHubEventHandler({
  config: {
    scope: [],
    // From appUrl, so the callback doesn't depend on proxy headers (X-Forwarded-Proto).
    redirectURL: new URL('/auth/github', useRuntimeConfig().public.appUrl).href,
  },
  async onSuccess(event, { user }) {
    await signIn(event, { provider: 'github', providerUserId: String(user.id) }, user.avatar_url ?? null);
    return sendRedirect(event, '/dashboard');
  },
  onError(event, error) {
    console.error('GitHub login failed:', error.message);
    throw createError({ status: 401, message: 'GitHub sign-in failed.' });
  },
});
