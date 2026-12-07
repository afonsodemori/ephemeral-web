import { setup } from '@nuxt/test-utils/e2e';
import { describe, expect, it } from 'vitest';
import { testAuthNuxtConfig, testLogin } from '../helpers/auth';
import { testEnv } from '../helpers/env';
import { hosts } from '../helpers/hosts';
import { request } from '../helpers/request';

const ADMIN_SUB = 'storage-admin';

// Its own server: the disk reserve is read from the environment at startup.
describe('POST /api/files when the disk is nearly full', async () => {
  const env = {
    ...testEnv(),
    NUXT_ADMIN_USERS: `google:${ADMIN_SUB}`,
    // 1 PiB: more than any test machine has free.
    NUXT_UPLOADS_MIN_FREE_BYTES: String(2 ** 50),
  };
  await setup({ env, nuxtConfig: testAuthNuxtConfig });

  it('refuses the file with 507 before reserving a key', async () => {
    const { cookie } = await testLogin(ADMIN_SUB);

    const res = await request('/api/files', {
      host: hosts.app,
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ name: 'a.png', size: 100, customKey: 'full-disk' }),
    });

    expect(res.status).toBe(507);
    expect(JSON.parse(res.body)).toMatchObject({
      message: 'Storage is full. Try again later.',
      data: { code: 'storage_full' },
    });
    // No key was reserved.
    const again = await request('/full-disk', { host: hosts.short });
    expect(again.status).toBe(404);
  });
});
