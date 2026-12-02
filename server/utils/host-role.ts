// Pure host matching, kept free of Nitro auto-imports so unit tests can import it.
// Request handlers use getHostRole(event) from ./host.ts.

export type HostRole = 'app' | 'short' | 'content' | 'unknown';

export interface HostUrls {
  appUrl: string;
  shortUrl: string;
  contentUrl: string;
}

/**
 * Maps a request `Host` header to its role by comparing it with the hosts of the
 * configured base URLs. The URL parser lowercases hosts and drops default ports.
 */
export function resolveHostRole(host: string | undefined, urls: HostUrls): HostRole {
  if (!host) return 'unknown';

  const requestHost = host.toLowerCase();

  if (requestHost === new URL(urls.appUrl).host) return 'app';
  if (requestHost === new URL(urls.shortUrl).host) return 'short';
  if (requestHost === new URL(urls.contentUrl).host) return 'content';

  return 'unknown';
}
