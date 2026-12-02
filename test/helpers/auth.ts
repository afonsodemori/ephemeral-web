import { fileURLToPath } from 'node:url';
import { hosts } from './hosts';
import { request } from './request';

const fixture = (name: string) => fileURLToPath(new URL(`../fixtures/server/${name}.ts`, import.meta.url));

/** Test-only routes for `setup({ nuxtConfig })`. Not part of any normal build. */
export const testAuthNuxtConfig = {
  serverHandlers: [
    { route: '/__test/login', method: 'get' as const, handler: fixture('login') },
    { route: '/__test/require-user', method: 'get' as const, handler: fixture('require-user') },
  ],
};

/** Signs in through the test login route. Returns the raw response and the `Cookie` header to send. */
export async function testLogin(githubId: number, login = `user${githubId}`) {
  const res = await request(`/__test/login?githubId=${githubId}&login=${login}`, { host: hosts.app });
  const setCookie = res.headers['set-cookie'] ?? [];
  const cookie = setCookie.map((c) => c.split(';')[0]).join('; ');

  return { res, setCookie, cookie };
}
