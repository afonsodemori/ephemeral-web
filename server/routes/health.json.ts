import { sql } from 'drizzle-orm';

// Answers on every host (server/middleware/host.ts lets it through). Recommended container healthcheck.
export default defineEventHandler((event) => {
  const config = useRuntimeConfig(event);

  let dbOk = true;
  try {
    useDb().run(sql`select 1`);
  } catch (error) {
    dbOk = false;
    console.error('[health] database check failed', error);
  }

  const { statusCode, body } = buildHealth({
    host: getRequestHost(event),
    role: getHostRole(event),
    env: config.environment,
    version: config.buildVersion,
    builtAt: config.buildTime,
    dbOk,
  });

  setResponseStatus(event, statusCode);
  setResponseHeaders(event, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });

  return body;
});
