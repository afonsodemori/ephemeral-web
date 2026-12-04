import { createError, sendRedirect } from 'nuxt/server';

// Google OAuth callback. Scopes `openid profile`: the stable account ID (`sub`) and the
// profile picture. No email. Google also sends the name, which is never read or stored.
export default defineOAuthGoogleEventHandler({
  config: {
    scope: ['openid', 'profile'],
    // From appUrl, so the callback doesn't depend on proxy headers (X-Forwarded-Proto).
    redirectURL: new URL('/auth/google', useRuntimeConfig().public.appUrl).href,
  },
  async onSuccess(event, { user }) {
    await signIn(event, { provider: 'google', providerUserId: String(user.sub) }, user.picture ?? null);
    return sendRedirect(event, '/dashboard');
  },
  onError(event, error) {
    console.error('Google login failed:', error.message);
    throw createError({ status: 401, message: 'Google sign-in failed.' });
  },
});
