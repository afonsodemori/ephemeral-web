import { setup } from '@nuxt/test-utils/e2e';
import { describe, expect, it } from 'vitest';
import { testAuthNuxtConfig, testLogin } from '../helpers/auth';
import { testEnv } from '../helpers/env';
import { hosts } from '../helpers/hosts';
import { request } from '../helpers/request';

describe('header', async () => {
  await setup({ env: testEnv(), nuxtConfig: testAuthNuxtConfig });

  const headerOf = (html: string) => html.match(/<header[\s\S]*?<\/header>/)?.[0] ?? '';

  it('shortens the sign-in label below sm', async () => {
    const res = await request('/', { host: hosts.app });
    const button = headerOf(res.body).match(/<a[^>]*href="\/auth\/github"[^>]*>[\s\S]*?<\/a>/)?.[0] ?? '';

    expect(button).toMatch(/<span class="sm:hidden">Sign in<\/span>/);
    expect(button).toMatch(/<span class="hidden sm:inline">Sign in with GitHub<\/span>/);
  });

  it('has no mobile menu toggle when signed out', async () => {
    const res = await request('/', { host: hosts.app });
    const header = headerOf(res.body);

    expect(header).not.toBe('');
    expect(header).not.toContain('data-slot="toggle"');
  });

  describe('signed in', () => {
    async function header() {
      const { cookie } = await testLogin(10, 'carol');
      const res = await request('/dashboard', { host: hosts.app, headers: { cookie } });
      expect(res.status).toBe(200);
      return headerOf(res.body);
    }

    it('has no mobile menu toggle', async () => {
      expect(await header()).not.toContain('data-slot="toggle"');
    });

    it('shows an account menu trigger: avatar always, username from sm up', async () => {
      const html = await header();
      const trigger = html.match(/<button[^>]*data-testid="account-menu"[^>]*>[\s\S]*?<\/button>/)?.[0] ?? '';

      expect(trigger).toContain('aria-label="Account menu"');
      // The test login has no avatar URL, so UAvatar shows its initial fallback.
      expect(trigger).toMatch(
        /<span data-slot="root"[^>]*rounded-full[^>]*>\s*<span data-slot="fallback"[^>]*>c<\/span>/,
      );
      expect(trigger).toMatch(/<span class="hidden sm:inline">carol<\/span>/);
    });

    it('keeps Sign out inside the closed menu, not inline in the header', async () => {
      expect(await header()).not.toContain('Sign out');
    });
  });
});
