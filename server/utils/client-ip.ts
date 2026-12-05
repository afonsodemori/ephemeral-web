import type { H3Event } from 'h3';

/**
 * The visitor's IP, for in-memory rate limits only (never stored). nginx sets
 * X-Real-IP to the visitor's address, overwriting any value the client sent
 * (docs/deployment.md). Without nginx (dev, tests), the socket address.
 */
export function clientIp(event: H3Event): string {
  return getRequestHeader(event, 'x-real-ip') || getRequestIP(event) || 'unknown';
}
