import { setup } from '@nuxt/test-utils/e2e';
import { describe, expect, it } from 'vitest';
import { testEnv } from '../helpers/env';
import { hosts } from '../helpers/hosts';
import { request } from '../helpers/request';

describe('/health.json', async () => {
  await setup({
    env: {
      ...testEnv(),
      NUXT_ENVIRONMENT: 'test',
      NUXT_BUILD_VERSION: 'feature-test-abc1234',
      NUXT_BUILD_TIME: '2026-11-18T17:59:31Z',
    },
  });

  // 127.0.0.1:3000 is the container healthcheck.
  it.each([
    [hosts.app, 'app'],
    [hosts.short, 'short'],
    [hosts.content, 'content'],
    ['example.com', 'unknown'],
    ['127.0.0.1:3000', 'unknown'],
  ])('answers on %s as the %s role', async (host, role) => {
    const res = await request('/health.json', { host });

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/^application\/json/);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(JSON.parse(res.body)).toEqual({
      status: 'up',
      service: 'ephemeral-web',
      host,
      role,
      env: 'test',
      version: 'feature-test-abc1234',
      built_at: '2026-11-18T17:59:31Z',
    });
  });
});
