/** `setTimeout`'s largest delay (2³¹−1 ms, about 24.8 days): a longer one fires at once. */
export const MAX_TIMEOUT_MS = 2 ** 31 - 1;

/**
 * Milliseconds until `expiresAt`, for the view page's expiry timer (#100): 0 once it has passed.
 * Null when there's nothing to schedule: the item never expires, or expires past `setTimeout`'s
 * maximum (nobody keeps a page open that long, and the server enforces the expiry anyway).
 */
export function msUntilExpiry(expiresAt: string | null, now = Date.now()): number | null {
  if (expiresAt === null) return null;
  const ms = new Date(expiresAt).getTime() - now;
  if (Number.isNaN(ms) || ms > MAX_TIMEOUT_MS) return null;
  return Math.max(0, ms);
}
