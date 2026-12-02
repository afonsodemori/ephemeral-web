import Database from 'better-sqlite3';
import { setup } from '@nuxt/test-utils/e2e';
import { describe, expect, it } from 'vitest';
import { testAuthNuxtConfig, testLogin } from '../helpers/auth';
import { testEnv } from '../helpers/env';
import { hosts } from '../helpers/hosts';
import { request } from '../helpers/request';

describe('auth', async () => {
  const env = testEnv();
  await setup({ env, nuxtConfig: testAuthNuxtConfig });

  /** Sets `banned_at` the way the operator does: with SQL on the live database. */
  function ban(githubId: number) {
    const sqlite = new Database(env.NUXT_DATABASE_PATH);
    try {
      sqlite.prepare('UPDATE users SET banned_at = ? WHERE github_id = ?').run(Date.now(), githubId);
    } finally {
      sqlite.close();
    }
  }

  it('sets an HttpOnly session cookie that is host-only', async () => {
    const { res, setCookie } = await testLogin(1);

    expect(res.status).toBe(204);
    expect(setCookie).toHaveLength(1);
    expect(setCookie[0]).toMatch(/^nuxt-auth-session=/);
    expect(setCookie[0]).toMatch(/;\s*HttpOnly/i);
    expect(setCookie[0]).not.toMatch(/;\s*Domain=/i);
  });

  it('redirects /dashboard to / when logged out', async () => {
    const res = await request('/dashboard', { host: hosts.app });

    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/');
  });

  it('serves /dashboard when logged in', async () => {
    const { cookie } = await testLogin(2, 'alice');

    const res = await request('/dashboard', { host: hosts.app, headers: { cookie } });

    expect(res.status).toBe(200);
    expect(res.body).toContain('alice');
  });

  it('redirects / to /dashboard when logged in', async () => {
    const { cookie } = await testLogin(3);

    const res = await request('/', { host: hosts.app, headers: { cookie } });

    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/dashboard');
  });

  describe('requireUser', () => {
    it('rejects a request without a session', async () => {
      const res = await request('/__test/require-user', { host: hosts.app });

      expect(res.status).toBe(401);
    });

    it('accepts a signed-in user and rejects them once banned', async () => {
      const { cookie } = await testLogin(4);

      const before = await request('/__test/require-user', { host: hosts.app, headers: { cookie } });
      expect(before.status).toBe(200);
      expect(JSON.parse(before.body)).toEqual({ githubId: 4 });

      ban(4);

      // Same, still validly sealed cookie: the ban is read from the DB.
      const after = await request('/__test/require-user', { host: hosts.app, headers: { cookie } });
      expect(after.status).toBe(403);
    });

    it('gives a banned user no session at login', async () => {
      await testLogin(5);
      ban(5);

      const { res, setCookie } = await testLogin(5);

      expect(res.status).toBe(403);
      expect(setCookie).toEqual([]);
    });
  });
});
