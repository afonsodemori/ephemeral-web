// Pure body builder for /health.json, kept free of Nitro auto-imports so unit tests can import it.
// The route is server/routes/health.json.ts.

import type { HostRole } from './host-role';

export interface HealthInput {
  /** The request's `Host` header, as received. */
  host: string;
  role: HostRole;
  env: string;
  /** Image tag (`<branch-slug>-<sha7>`), `dev` outside a CI image. */
  version: string;
  /** Image build time (ISO 8601), empty outside a CI image. */
  builtAt: string;
  dbOk: boolean;
}

export interface HealthBody {
  status: 'up' | 'down';
  service: 'ephemeral-web';
  host: string;
  role: HostRole;
  env: string;
  version: string;
  built_at: string | null;
}

export function buildHealth(input: HealthInput): { statusCode: 200 | 503; body: HealthBody } {
  return {
    statusCode: input.dbOk ? 200 : 503,
    body: {
      status: input.dbOk ? 'up' : 'down',
      service: 'ephemeral-web',
      host: input.host,
      role: input.role,
      env: input.env,
      version: input.version,
      built_at: input.builtAt || null,
    },
  };
}
