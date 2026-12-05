import { createLinkSchema } from '#shared/schemas/link';

// Creates a short link. Rules: docs/specs/mvp.md (Limits).
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const config = useRuntimeConfig(event).public;
  const { url, ...expiry } = await readValidatedBody(event, createLinkSchema(config).parse);

  // No await from here on: the quota check and the insert run in one tick.
  const now = new Date();
  const expiresAt = expiresAtFor(expiry, user, now);
  enforceCreateQuota(user, now);

  const item = insertWithUniqueKey(useDb(), {
    kind: 'link',
    targetUrl: url,
    createdBy: user.id,
    createdAt: now,
    expiresAt,
  });

  return {
    key: item.key,
    shortUrl: shortUrlFor(config, item.key),
    expiresAt: item.expiresAt?.toISOString() ?? null,
  };
});
