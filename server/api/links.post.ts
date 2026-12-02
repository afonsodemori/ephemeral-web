import { createLinkSchema } from '#shared/schemas/link';

// Creates a short link. Rules: docs/specs/mvp.md (Limits).
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const config = useRuntimeConfig(event).public;
  const { url } = await readValidatedBody(event, createLinkSchema(config).parse);

  // No await from here on: the quota check and the insert run in one tick.
  const now = new Date();
  enforceCreateQuota(user, now);

  const item = insertWithUniqueKey(useDb(), {
    kind: 'link',
    targetUrl: url,
    createdBy: user.githubId,
    createdAt: now,
    expiresAt: new Date(now.getTime() + MAX_TTL_MS),
  });

  return {
    key: item.key,
    shortUrl: `${config.shortUrl.replace(/\/+$/, '')}/${item.key}`,
    expiresAt: item.expiresAt!.toISOString(),
  };
});
