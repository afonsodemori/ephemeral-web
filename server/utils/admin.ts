// Pure parsing, kept free of Nitro auto-imports so unit tests can import it.
// Request handlers use isAdmin(githubId) from ./auth.ts.

/**
 * Parses `NUXT_ADMIN_GITHUB_IDS`: comma-separated numeric GitHub user IDs.
 * Spaces are ignored and entries that aren't plain digits are dropped.
 * Takes `unknown` because Nuxt's env parsing turns a single ID into a number.
 */
export function parseAdminIds(raw: unknown): Set<number> {
  const ids = new Set<number>();

  for (const entry of String(raw ?? '').split(',')) {
    const value = entry.trim();
    if (/^\d+$/.test(value)) ids.add(Number(value));
  }

  return ids;
}
