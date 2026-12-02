// Test-only login, injected by test/helpers/auth.ts through `setup({ nuxtConfig })`.
// It lives outside server/, so it never ships in a build.
// GET /__test/login?githubId=1&login=alice signs in like the GitHub callback does.
export default defineEventHandler(async (event) => {
  const query = getQuery(event);
  const githubId = Number(query.githubId);
  const login = String(query.login ?? `user${githubId}`);

  await signIn(event, { githubId, login, avatarUrl: null });
  setResponseStatus(event, 204);
  return null;
});
