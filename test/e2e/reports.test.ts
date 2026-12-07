import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { setup } from '@nuxt/test-utils/e2e';
import { afterAll, describe, expect, it } from 'vitest';
import { testEnv } from '../helpers/env';
import { hosts } from '../helpers/hosts';
import { request } from '../helpers/request';
import { DAY_MS, seed } from '../helpers/seed';

describe('Report Abuse', async () => {
  // Stands in for the email API: with no API key, it must never be called.
  const emailRequests: string[] = [];
  const emailApi = http.createServer((req, res) => {
    emailRequests.push(`${req.method} ${req.url}`);
    res.end('{}');
  });
  await new Promise<void>((resolve) => emailApi.listen(0, '127.0.0.1', resolve));
  afterAll(() => new Promise<void>((resolve) => emailApi.close(() => resolve())));

  const env = {
    ...testEnv(),
    NUXT_EMAIL_API_URL: `http://127.0.0.1:${(emailApi.address() as AddressInfo).port}/emails`,
  };
  await setup({
    env,
    nuxtConfig: {
      serverHandlers: [
        {
          route: '/__test/run-reports-purge',
          method: 'post',
          handler: fileURLToPath(new URL('../fixtures/server/run-reports-purge.ts', import.meta.url)),
        },
      ],
    },
  });

  function withDb<T>(fn: (sqlite: Database.Database) => T): T {
    const sqlite = new Database(env.NUXT_DATABASE_PATH);
    try {
      return fn(sqlite);
    } finally {
      sqlite.close();
    }
  }

  const reportsFor = (key: string) =>
    withDb(
      (sqlite) => sqlite.prepare('SELECT * FROM reports WHERE item_key = ?').all(key) as Record<string, unknown>[],
    );
  const countReports = () => withDb((sqlite) => sqlite.prepare('SELECT COUNT(*) FROM reports').pluck().get() as number);

  // Each test reports from its own address, so rate limit buckets don't mix.
  let lastIp = 0;
  const nextIp = () => `10.0.0.${++lastIp}`;

  function report(body: unknown, ip = nextIp(), host: string = hosts.app) {
    return request('/api/reports', {
      host,
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-real-ip': ip },
      body: JSON.stringify(body),
    });
  }

  const valid = { itemKey: 'http://short.test/Rep0001', reason: 'phishing', details: 'Imitates a bank login.' };

  it('stores a valid report under the extracted key, without a session', async () => {
    seed(env.NUXT_DATABASE_PATH, { key: 'Rep0001' });

    const res = await report({ ...valid, reporterEmail: 'me@example.com', website: '' });

    expect(res.status).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ ok: true });
    expect(reportsFor('Rep0001')).toEqual([
      expect.objectContaining({
        reason: 'phishing',
        details: 'Imitates a bank login.',
        reporter_email: 'me@example.com',
        created_at: expect.any(Number),
        // No API key: the email is only logged, so it isn't marked as sent.
        notified_at: null,
      }),
    ]);
  });

  it('stores a report for an unknown key with the same answer', async () => {
    const res = await report({ ...valid, itemKey: 'http://app.test/view/Unknwn1' });

    expect(res.status).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ ok: true });
    expect(reportsFor('Unknwn1')).toHaveLength(1);
  });

  it('answers 200 and stores nothing when the honeypot is filled', async () => {
    const before = countReports();

    const res = await report({ ...valid, itemKey: 'Honey01', website: 'https://spam.example' });

    expect(res.status).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ ok: true });
    expect(countReports()).toBe(before);
  });

  it.each([
    ['an unknown reason', { reason: 'rude' }],
    ['blank details', { details: '   ' }],
    ['details over 2000 characters', { details: 'a'.repeat(2001) }],
    ['no key in the input', { itemKey: 'https://example.com/some/page' }],
    ['an invalid email', { reporterEmail: 'not-an-email' }],
  ])('rejects %s with 400 and stores nothing', async (_, input) => {
    const before = countReports();

    const res = await report({ ...valid, ...input });

    expect(res.status).toBe(400);
    // #106: a code next to the zod issues it always sent, whose messages are `errors.*` keys.
    expect(JSON.parse(res.body)).toMatchObject({
      message: 'Invalid report.',
      data: {
        code: 'report_invalid',
        issues: [expect.objectContaining({ message: expect.stringMatching(/^errors\./) })],
      },
    });
    expect(countReports()).toBe(before);
  });

  it('rejects a non-JSON body with 400', async () => {
    const res = await request('/api/reports', {
      host: hosts.app,
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-real-ip': nextIp() },
      body: 'not json',
    });

    expect(res.status).toBe(400);
  });

  it('answers 429 after 5 reports from one address in an hour', async () => {
    const ip = nextIp();
    const responses = [];
    for (let i = 0; i < 6; i++) responses.push(await report({ ...valid, itemKey: 'Burst01' }, ip));

    expect(responses.map((res) => res.status)).toEqual([200, 200, 200, 200, 200, 429]);
    expect(JSON.parse(responses[5]!.body).data).toEqual({ code: 'too_many_reports' });
    expect(reportsFor('Burst01')).toHaveLength(5);
    // Another address is not affected.
    expect((await report({ ...valid, itemKey: 'Burst01' })).status).toBe(200);
  });

  it('does not exist on the short host', async () => {
    const res = await report(valid, nextIp(), hosts.short);

    expect(res.status).toBe(404);
  });

  it('makes no request to the email API without an API key', () => {
    expect(countReports()).toBeGreaterThan(0);
    expect(emailRequests).toEqual([]);
  });

  it('deletes reports older than 90 days in reports:purge', async () => {
    const now = Date.now();
    withDb((sqlite) => {
      const insert = sqlite.prepare(
        "INSERT INTO reports (item_key, reason, details, created_at) VALUES (?, 'spam', 'old', ?)",
      );
      insert.run('Old0001', now - 91 * DAY_MS);
      insert.run('Recent1', now - 89 * DAY_MS);
    });

    const res = await request('/__test/run-reports-purge', { host: hosts.app, method: 'POST' });

    expect(res.status).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ deleted: 1 });
    expect(reportsFor('Old0001')).toEqual([]);
    expect(reportsFor('Recent1')).toHaveLength(1);
  });

  it('serves /report with the key prefilled from the query string', async () => {
    const res = await request('/report?key=abc1234', { host: hosts.app });

    expect(res.status).toBe(200);
    expect(res.body).toContain('Report abuse');
    expect(res.body).toContain('short link, paste or file');
    expect(res.body).toMatch(/value="abc1234"/);
    // The honeypot is rendered but kept out of the tab order.
    expect(res.body).toMatch(/<input[^>]*name="website"[^>]*>/);
    expect(res.body.match(/<input[^>]*name="website"[^>]*>/)![0]).toContain('tabindex="-1"');
  });
});
