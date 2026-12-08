import { z } from 'zod';
import { errorKey } from '../utils/error-codes';
import { customKeyField } from './custom-key';
import { expiryFields, requireCustomExpiry } from './expiry';
import { passwordField } from './password';

// Shared by the dashboard form (UForm) and POST /api/links (readValidatedBody).
// Rules: docs/specs/items.md (Limits). Pure module: no Nuxt auto-imports.
// Messages are `errors.*` keys the form translates (app/utils/form-validation.ts).

export const LINK_URL_MAX = 2048;

/** Our own base URLs (`runtimeConfig.public`): links may not point at them. */
export interface OwnHosts {
  appUrl: string;
  shortUrl: string;
  contentUrl: string;
}

function parseUrl(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

/** Lowercased hostname without a trailing dot, so `FNS.fyi.` matches `fns.fyi`. */
function normalizeHostname(hostname: string): string {
  return hostname.toLowerCase().replace(/\.$/, '');
}

/**
 * Builds the link schema. A factory because the forbidden hosts come from runtime
 * config: the app passes `useRuntimeConfig().public`, the server `useRuntimeConfig(event).public`.
 * Own hosts are compared by hostname, so a different port is still rejected.
 */
export function createLinkSchema(hosts: OwnHosts) {
  const ownHostnames = new Set(
    [hosts.appUrl, hosts.shortUrl, hosts.contentUrl].map((url) => normalizeHostname(new URL(url).hostname)),
  );

  const url = z
    .string()
    .trim()
    .min(1, errorKey('url_required'))
    .max(LINK_URL_MAX, errorKey('too_long'))
    .refine((value) => parseUrl(value) !== null, { message: errorKey('url_invalid'), abort: true })
    .refine((value) => ['http:', 'https:'].includes(parseUrl(value)!.protocol), {
      message: errorKey('url_scheme'),
      abort: true,
    })
    .refine(
      (value) => {
        const parsed = parseUrl(value)!;
        return !parsed.username && !parsed.password;
      },
      { message: errorKey('url_credentials'), abort: true },
    )
    .refine((value) => !ownHostnames.has(normalizeHostname(parseUrl(value)!.hostname)), {
      message: errorKey('url_own_host'),
    });

  return z
    .object({ url, customKey: customKeyField.optional(), password: passwordField.optional(), ...expiryFields })
    .superRefine(requireCustomExpiry);
}

export type LinkInput = z.output<ReturnType<typeof createLinkSchema>>;
