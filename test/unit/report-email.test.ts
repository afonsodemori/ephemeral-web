import { describe, expect, it } from 'vitest';
import { formatReportEmail } from '../../server/utils/reports';

const report = { id: 7, itemKey: 'abc1234', reason: 'phishing' as const, details: 'Fake bank.', reporterEmail: null };
const hosts = { appUrl: 'https://ephemeral.afonso.dev', shortUrl: 'https://fns.fyi' };

describe('formatReportEmail', () => {
  it('describes a reported link and its creator', () => {
    const { subject, text } = formatReportEmail({
      ...hosts,
      report,
      item: {
        kind: 'link',
        status: 'live',
        targetUrl: 'https://evil.example/login',
        preview: null,
        creatorId: 42,
        creatorLogin: 'mallory',
      },
    });

    expect(subject).toBe('[ephemeral ephemeral.afonso.dev] Abuse report: phishing abc1234');
    expect(text).toContain('Short URL: https://fns.fyi/abc1234');
    expect(text).toContain('Kind: link');
    expect(text).toContain('Status: live');
    expect(text).toContain('Creator: GitHub ID 42 (mallory)');
    expect(text).toContain('Target: https://evil.example/login');
    expect(text).toContain('Reason: phishing');
    expect(text).toContain('Reporter email: (none)');
    expect(text).toContain('Fake bank.');
    expect(text).not.toContain('View URL');
  });

  it('quotes a paste and links its page', () => {
    const { text } = formatReportEmail({
      ...hosts,
      report: { ...report, reporterEmail: 'me@example.com' },
      item: { kind: 'paste', status: 'live', targetUrl: null, preview: 'spam text', creatorId: 42, creatorLogin: null },
    });

    expect(text).toContain('View URL: https://ephemeral.afonso.dev/view/abc1234');
    expect(text).toContain('spam text');
    expect(text).toContain('Reporter email: me@example.com');
  });

  it('says when the key is unknown', () => {
    const { text } = formatReportEmail({ ...hosts, report, item: null });

    expect(text).toContain('unknown key (possible typo)');
  });
});
