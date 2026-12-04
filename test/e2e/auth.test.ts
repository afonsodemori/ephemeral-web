import Database from 'better-sqlite3';
import { setup } from '@nuxt/test-utils/e2e';
import { describe, expect, it } from 'vitest';
import { testAuthNuxtConfig, testLogin } from '../helpers/auth';
import { testEnv } from '../helpers/env';
import { hosts } from '../helpers/hosts';
import { request } from '../helpers/request';

describe('auth', async () => {
  const env = {
    ...testEnv(),
    NUXT_OAUTH_GOOGLE_CLIENT_ID: 'test-client-id',
    NUXT_OAUTH_GOOGLE_CLIENT_SECRET: 'test-client-secret',
  };
  await setup({ env, nuxtConfig: testAuthNuxtConfig });

  /** Sets `banned_at` the way the operator does: with SQL on the live database. */
  function ban(publicId: string) {
    const sqlite = new Database(env.NUXT_DATABASE_PATH);
    try {
      sqlite.prepare('UPDATE users SET banned_at = ? WHERE public_id = ?').run(Date.now(), publicId);
    } finally {
      sqlite.close();
    }
  }

  it('sets an HttpOnly session cookie that is host-only', async () => {
    const { res, setCookie } = await testLogin(1);

    expect(res.status).toBe(200);
    expect(setCookie).toHaveLength(1);
    expect(setCookie[0]).toMatch(/^nuxt-auth-session=/);
    expect(setCookie[0]).toMatch(/;\s*HttpOnly/i);
    expect(setCookie[0]).not.toMatch(/;\s*Domain=/i);
  });

  it('sends /auth/google to Google with no email scope and the app host callback', async () => {
    const res = await request('/auth/google', { host: hosts.app });

    expect(res.status).toBe(302);
    const location = new URL(res.headers.location!);
    expect(location.origin + location.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(location.searchParams.get('scope')).toBe('openid profile');
    expect(location.searchParams.get('client_id')).toBe('test-client-id');
    expect(location.searchParams.get('redirect_uri')).toBe(`http://${hosts.app}/auth/google`);
  });

  it('has no GitHub login route', async () => {
    const res = await request('/auth/github', { host: hosts.app });

    expect(res.status).toBe(404);
  });

  it('redirects /dashboard to / when logged out', async () => {
    const res = await request('/dashboard', { host: hosts.app });

    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/');
  });

  it('serves /dashboard when logged in', async () => {
    const { cookie } = await testLogin(2);

    const res = await request('/dashboard', { host: hosts.app, headers: { cookie } });

    expect(res.status).toBe(200);
    expect(res.body).toContain('data-testid="account-menu"');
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
      const { cookie, user } = await testLogin(4);

      const before = await request('/__test/require-user', { host: hosts.app, headers: { cookie } });
      expect(before.status).toBe(200);
      expect(JSON.parse(before.body)).toEqual({ publicId: user.publicId });

      ban(user.publicId);

      // Same, still validly sealed cookie: the ban is read from the DB.
      const after = await request('/__test/require-user', { host: hosts.app, headers: { cookie } });
      expect(after.status).toBe(403);
    });

    it('rejects a session from the GitHub login era', async () => {
      const legacy = await request('/__test/legacy-session', { host: hosts.app });
      const cookie = (legacy.headers['set-cookie'] ?? []).map((c) => c.split(';')[0]).join('; ');
      expect(cookie).toMatch(/^nuxt-auth-session=/);

      const res = await request('/__test/require-user', { host: hosts.app, headers: { cookie } });

      expect(res.status).toBe(401);
    });

    it('gives a banned user no session at login', async () => {
      const { user } = await testLogin(5);
      ban(user.publicId);

      const { res, setCookie } = await testLogin(5);

      expect(res.status).toBe(403);
      expect(setCookie).toEqual([]);
    });
  });
});
