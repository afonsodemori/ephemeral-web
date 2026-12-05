// Pure parsing, kept free of Nitro auto-imports so unit tests can import it.
// Request handlers use isAdmin(user) from ./auth.ts.

/** The `provider:id` form `NUXT_ADMIN_USERS` lists admins in, e.g. `google:1234`. */
export function adminEntry(provider: string, providerUserId: string): string {
  return `${provider}:${providerUserId}`;
}

/**
 * Parses `NUXT_ADMIN_USERS`: comma-separated `provider:id` entries, e.g.
 * `google:110248495921238986420`. Spaces are ignored, the provider is lowercased,
 * and entries without a provider or an ID are dropped. IDs stay strings.
 * Takes `unknown` because Nuxt's env parsing may turn the value into another type.
 */
export function parseAdminUsers(raw: unknown): Set<string> {
  const entries = new Set<string>();

  for (const entry of String(raw ?? '').split(',')) {
    const match = /^([a-z]+):(\S+)$/i.exec(entry.trim());
    if (match) entries.add(adminEntry(match[1]!.toLowerCase(), match[2]!));
  }

  return entries;
}
