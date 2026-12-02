// Test-only: exposes requireUser(), as create and delete routes will use it.
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  return { githubId: user.githubId };
});
