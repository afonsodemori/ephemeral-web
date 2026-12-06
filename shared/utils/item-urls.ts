/** Base URLs from `runtimeConfig.public`. */
interface ItemHosts {
  appUrl: string;
  shortUrl: string;
  contentUrl: string;
}

/** `<short-host>/<key>`: the public URL of any item. */
export function shortUrlFor(hosts: Pick<ItemHosts, 'shortUrl'>, key: string): string {
  return `${hosts.shortUrl.replace(/\/+$/, '')}/${key}`;
}

/** `<app-host>/view/<key>`: the page of a paste, a file or a protected item. */
export function viewUrlFor(hosts: Pick<ItemHosts, 'appUrl'>, key: string): string {
  return new URL(`/view/${key}`, hosts.appUrl).href;
}

/** `<content-host>/<key>`: where a file's bytes are served (docs/specs/files.md). */
export function contentUrlFor(hosts: Pick<ItemHosts, 'contentUrl'>, key: string): string {
  return `${hosts.contentUrl.replace(/\/+$/, '')}/${key}`;
}

/**
 * A content URL with a flag such as `download` or `raw` appended: `?download`, or `&download` after
 * a signed URL's `?exp=…&sig=…` (the signature doesn't cover it).
 */
export function contentUrlWith(contentUrl: string, flag: 'download' | 'raw'): string {
  return `${contentUrl}${contentUrl.includes('?') ? '&' : '?'}${flag}`;
}
