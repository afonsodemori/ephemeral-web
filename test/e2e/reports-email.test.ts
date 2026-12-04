import http from 'node:http';
import type { AddressInfo } from 'node:net';
import Database from 'better-sqlite3';
import { setup } from '@nuxt/test-utils/e2e';
import { afterAll, describe, expect, it } from 'vitest';
import { testAuthNuxtConfig, testLogin } from '../helpers/auth';
import { testEnv } from '../helpers/env';
import { hosts } from '../helpers/hosts';
import { request } from '../helpers/request';
import { seed } from '../helpers/seed';

interface EmailRequest {
  authorization: string | undefined;
  body: { from: string; to: string[]; subject: string; text: string };
}

describe('abuse report email (with an API key)', async () => {
  // Stands in for Resend. Answers 500 when the subject mentions FailKey.
  const received: EmailRequest[] = [];
  const emailApi = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as EmailRequest['body'];
      received.push({ authorization: req.headers.authorization, body });
      res.statusCode = body.subject.includes('FailKey') ? 500 : 200;
      res.setHeader('content-type', 'application/json');
      res.end('{"id":"test"}');
    });
  });
  await new Promise<void>((resolve) => emailApi.listen(0, '127.0.0.1', resolve));
  afterAll(() => new Promise<void>((resolve) => emailApi.close(() => resolve())));

  const env = {
    ...testEnv(),
    NUXT_EMAIL_API_URL: `http://127.0.0.1:${(emailApi.address() as AddressInfo).port}/emails`,
    NUXT_EMAIL_API_KEY: 're_test_key',
    NUXT_EMAIL_FROM: 'Ephemeral <abuse@example.com>',
    NUXT_ABUSE_NOTIFY_TO: 'operator@example.com',
  };
  await setup({ env, nuxtConfig: testAuthNuxtConfig });

  const notifiedAt = (key: string) => {
    const sqlite = new Database(env.NUXT_DATABASE_PATH);
    try {
      return sqlite.prepare('SELECT notified_at FROM reports WHERE item_key = ?').pluck().get(key);
    } finally {
      sqlite.close();
    }
  };

  const report = (itemKey: string, ip: string) =>
    request('/api/reports', {
      host: hosts.app,
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-real-ip': ip },
      body: JSON.stringify({ itemKey, reason: 'phishing', details: 'Imitates a bank.' }),
    });

  it('emails the operator with the item and its creator, then sets notified_at', async () => {
    const { user } = await testLogin(4242);
    seed(env.NUXT_DATABASE_PATH, { key: 'Mail001', targetUrl: 'https://evil.example/login', createdBy: user.id });

    const res = await report('http://short.test/Mail001', '10.1.0.1');

    expect(res.status).toBe(200);
    expect(received).toHaveLength(1);
    const [email] = received;
    expect(email!.authorization).toBe('Bearer re_test_key');
    expect(email!.body).toMatchObject({
      from: 'Ephemeral <abuse@example.com>',
      to: ['operator@example.com'],
      subject: '[ephemeral app.test] Abuse report: phishing Mail001',
    });
    expect(email!.body.text).toContain('Target: https://evil.example/login');
    expect(email!.body.text).toContain(`Creator: account ${user.publicId}`);
    expect(email!.body.text).toContain('Imitates a bank.');
    expect(notifiedAt('Mail001')).toEqual(expect.any(Number));
  });

  it('still answers 200 and keeps the report when the email fails', async () => {
    const res = await report('FailKey', '10.1.0.2');

    expect(res.status).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ ok: true });
    expect(notifiedAt('FailKey')).toBeNull();
  });
});
