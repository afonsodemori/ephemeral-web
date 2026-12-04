// Test-only: exposes requireUser(), as create and delete routes use it.
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  return { publicId: user.publicId };
});
