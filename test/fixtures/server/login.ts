// Test-only login, injected by test/helpers/auth.ts through `setup({ nuxtConfig })`.
// It lives outside server/, so it never ships in a build.
// GET /__test/login?providerUserId=1[&avatarUrl=…] signs in as google:1 like the OAuth callback does,
// and answers the user's internal `id` (for seeding items) and `publicId`.
export default defineEventHandler(async (event) => {
  const query = getQuery(event);
  const providerUserId = String(query.providerUserId);
  const avatarUrl = query.avatarUrl ? String(query.avatarUrl) : null;

  const user = await signIn(event, { provider: 'google', providerUserId }, avatarUrl);
  return { id: user.id, publicId: user.publicId };
});
