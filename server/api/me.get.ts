// What the dashboard needs to know about the signed-in user: which expiry options to show.
// Cosmetic only: every create re-checks the role on the server.
export default defineEventHandler(async (event): Promise<{ isAdmin: boolean }> => {
  const user = await requireUser(event);
  setResponseHeader(event, 'Cache-Control', 'no-store');

  return { isAdmin: isAdmin(user) };
});
