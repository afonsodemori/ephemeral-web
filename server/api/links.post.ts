import { createLinkSchema } from '#shared/schemas/link';

// Creates a short link. Rules: docs/specs/items.md (Limits).

/** The fields are small: a URL of at most 2048 characters, JSON-escaped up to 6×. */
const MAX_BODY_BYTES = 16 * 1024;

export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  assertBodySize(event, MAX_BODY_BYTES);
  const config = useRuntimeConfig(event).public;
  const { url, customKey, password, ...expiry } = await readValidatedBody(event, createLinkSchema(config).parse);
  // Hashed before the quota check: nothing may await between the check and the insert.
  const passwordHash = password ? await hashPassword(password) : null;

  // No await from here on: the quota check and the insert run in one tick.
  const now = new Date();
  const expiresAt = expiresAtFor(expiry, user, now);
  if (customKey !== undefined) assertCustomKeyAllowed(customKey, user);
  enforceCreateQuota(user, now);

  const item = insertItem(
    useDb(),
    {
      kind: 'link',
      targetUrl: url,
      passwordHash,
      createdBy: user.id,
      createdAt: now,
      expiresAt,
    },
    customKey,
  );

  return {
    key: item.key,
    shortUrl: shortUrlFor(config, item.key),
    expiresAt: item.expiresAt?.toISOString() ?? null,
    protected: item.passwordHash !== null,
  };
});
