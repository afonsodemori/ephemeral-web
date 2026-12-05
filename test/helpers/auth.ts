import { fileURLToPath } from 'node:url';
import { hosts } from './hosts';
import { request } from './request';

const fixture = (name: string) => fileURLToPath(new URL(`../fixtures/server/${name}.ts`, import.meta.url));

/** Test-only routes for `setup({ nuxtConfig })`. Not part of any normal build. */
export const testAuthNuxtConfig = {
  serverHandlers: [
    { route: '/__test/login', method: 'get' as const, handler: fixture('login') },
    { route: '/__test/require-user', method: 'get' as const, handler: fixture('require-user') },
    { route: '/__test/legacy-session', method: 'get' as const, handler: fixture('legacy-session') },
  ],
};

export interface TestUser {
  /** Internal `users.id`: what `items.created_by` holds. */
  id: number;
  publicId: string;
}

/**
 * Signs in as `google:<providerUserId>` through the test login route.
 * Returns the raw response, the `Cookie` header to send and, unless refused, the user.
 */
export async function testLogin(providerUserId: string | number, options: { avatarUrl?: string } = {}) {
  const params = new URLSearchParams({ providerUserId: String(providerUserId) });
  if (options.avatarUrl) params.set('avatarUrl', options.avatarUrl);

  const res = await request(`/__test/login?${params}`, { host: hosts.app });
  const setCookie = res.headers['set-cookie'] ?? [];
  const cookie = setCookie.map((c) => c.split(';')[0]).join('; ');
  const user = res.status === 200 ? (JSON.parse(res.body) as TestUser) : null;

  return { res, setCookie, cookie, user: user! };
}
