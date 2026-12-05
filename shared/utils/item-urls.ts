/** Base URLs from `runtimeConfig.public`. */
interface ItemHosts {
  appUrl: string;
  shortUrl: string;
}

/** `<short-host>/<key>`: the public URL of any item. */
export function shortUrlFor(hosts: Pick<ItemHosts, 'shortUrl'>, key: string): string {
  return `${hosts.shortUrl.replace(/\/+$/, '')}/${key}`;
}

/** `<app-host>/view/<key>`: the page of a paste. */
export function viewUrlFor(hosts: Pick<ItemHosts, 'appUrl'>, key: string): string {
  return new URL(`/view/${key}`, hosts.appUrl).href;
}
