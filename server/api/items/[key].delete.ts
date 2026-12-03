// Owner delete. Rules: docs/specs/mvp.md (Item lifecycle).
// Someone else's item gets 404, not 403, so keys can't be probed.
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const key = getRouterParam(event, 'key') ?? '';

  if (!deleteOwnItem(useDb(), key, user.githubId)) {
    throw createError({ statusCode: 404, statusMessage: 'Item not found' });
  }

  setResponseStatus(event, 204);
  return null;
});
