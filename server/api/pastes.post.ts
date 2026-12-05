import { pasteSchema } from '#shared/schemas/paste';

// Creates a text paste. Rules: docs/specs/mvp.md (Limits).
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  assertBodySize(event, MAX_JSON_BODY_BYTES);
  const config = useRuntimeConfig(event).public;
  const { content, ...expiry } = await readValidatedBody(event, pasteSchema.parse);

  // No await from here on: the quota check and the insert run in one tick.
  const now = new Date();
  const expiresAt = expiresAtFor(expiry, user, now);
  enforceCreateQuota(user, now);

  const item = insertWithUniqueKey(useDb(), {
    kind: 'paste',
    content,
    createdBy: user.id,
    createdAt: now,
    expiresAt,
  });

  return {
    key: item.key,
    shortUrl: shortUrlFor(config, item.key),
    viewUrl: viewUrlFor(config, item.key),
    expiresAt: item.expiresAt?.toISOString() ?? null,
  };
});
