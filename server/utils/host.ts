import type { H3Event } from 'h3';
import { resolveHostRole, type HostRole } from './host-role';

/**
 * Role of the host this request was sent to. Reads only the `Host` header:
 * nginx passes the original host, and `X-Forwarded-Host` is client-controlled.
 */
export function getHostRole(event: H3Event): HostRole {
  return resolveHostRole(getRequestHost(event), useRuntimeConfig(event).public);
}
