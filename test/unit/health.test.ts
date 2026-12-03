import { describe, expect, it } from 'vitest';
import { buildHealth, type HealthInput } from '../../server/utils/health';

const input: HealthInput = {
  host: 'fns.fyi',
  role: 'short',
  env: 'production',
  version: 'main-6cceefa',
  builtAt: '2026-11-18T17:59:31Z',
  dbOk: true,
};

describe('buildHealth', () => {
  it('reports up with 200 when the database answers', () => {
    expect(buildHealth(input)).toEqual({
      statusCode: 200,
      body: {
        status: 'up',
        service: 'ephemeral-web',
        host: 'fns.fyi',
        role: 'short',
        env: 'production',
        version: 'main-6cceefa',
        built_at: '2026-11-18T17:59:31Z',
      },
    });
  });

  it('reports down with 503 when the database fails', () => {
    const { statusCode, body } = buildHealth({ ...input, dbOk: false });

    expect(statusCode).toBe(503);
    expect(body.status).toBe('down');
  });

  it('reports built_at as null outside a CI image', () => {
    expect(buildHealth({ ...input, version: 'dev', builtAt: '' }).body).toMatchObject({
      version: 'dev',
      built_at: null,
    });
  });
});
