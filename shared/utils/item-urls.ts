/**
 * How long a signed content URL works (#76): long enough to play a long video to the end with Range
 * requests, never past the item's expiry (server/utils/unlocked.ts). Shared, so the File tab can say it.
 */
export const CONTENT_URL_TTL_SECONDS = 4 * 60 * 60;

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

/** `<content-host>/<key>`: where a file's bytes and a paste's text are served (docs/specs/files.md, #102). */
export function contentUrlFor(hosts: Pick<ItemHosts, 'contentUrl'>, key: string): string {
  return `${hosts.contentUrl.replace(/\/+$/, '')}/${key}`;
}

/** Query flags the content host reads: `download`, `raw` (Markdown source, or a paste's text), and a video's `transcoded` and `poster`. */
export type ContentFlag = 'download' | 'raw' | 'transcoded' | 'poster';

/**
 * A content URL with flags appended: `?download`, `?transcoded&download`, or `&download` after
 * a signed URL's `?exp=…&sig=…` (the signature doesn't cover them).
 */
export function contentUrlWith(contentUrl: string, ...flags: ContentFlag[]): string {
  if (flags.length === 0) return contentUrl;
  return `${contentUrl}${contentUrl.includes('?') ? '&' : '?'}${flags.join('&')}`;
}
