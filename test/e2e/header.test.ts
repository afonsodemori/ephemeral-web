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
    async function header(options: { avatarUrl?: string } = {}) {
      const { cookie } = await testLogin(10, options);
      const res = await request('/dashboard', { host: hosts.app, headers: { cookie } });
      expect(res.status).toBe(200);
      return headerOf(res.body);
    }

    it('has no mobile menu toggle', async () => {
      expect(await header()).not.toContain('data-slot="toggle"');
    });

    it('shows an account menu trigger with the avatar only, no name', async () => {
      const html = await header({ avatarUrl: 'https://avatars.test/10.png' });
      const trigger = html.match(/<button[^>]*data-testid="account-menu"[^>]*>[\s\S]*?<\/button>/)?.[0] ?? '';

      expect(trigger).toContain('aria-label="Account menu"');
      expect(trigger).toMatch(/<img[^>]*src="https:\/\/avatars\.test\/10\.png"/);
      expect(trigger).not.toContain('sm:inline');
    });

    it('falls back to an icon without an avatar URL', async () => {
      const html = await header();
      const trigger = html.match(/<button[^>]*data-testid="account-menu"[^>]*>[\s\S]*?<\/button>/)?.[0] ?? '';

      expect(trigger).toMatch(/<span data-slot="root"[^>]*rounded-full/);
      expect(trigger).not.toContain('<img');
    });

    it('keeps Sign out inside the closed menu, not inline in the header', async () => {
      expect(await header()).not.toContain('Sign out');
    });
  });
});
