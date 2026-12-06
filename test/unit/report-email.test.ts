import { describe, expect, it } from 'vitest';
import { formatReportEmail } from '../../server/utils/reports';

const report = { id: 7, itemKey: 'abc1234', reason: 'phishing' as const, details: 'Fake bank.', reporterEmail: null };
const hosts = {
  appUrl: 'https://ephemeral.afonso.dev',
  shortUrl: 'https://fns.fyi',
  contentUrl: 'https://ephemeralusercontent.demori.xyz',
};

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
        file: null,
        creatorPublicId: 'Pub1234567',
      },
    });

    expect(subject).toBe('[ephemeral ephemeral.afonso.dev] Abuse report: phishing abc1234');
    expect(text).toContain('Short URL: https://fns.fyi/abc1234');
    expect(text).toContain('Kind: link');
    expect(text).toContain('Status: live');
    expect(text).toContain('Creator: account Pub1234567');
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
      item: {
        kind: 'paste',
        status: 'live',
        targetUrl: null,
        preview: 'spam text',
        file: null,
        creatorPublicId: 'Pub1234567',
      },
    });

    expect(text).toContain('View URL: https://ephemeral.afonso.dev/view/abc1234');
    expect(text).toContain('spam text');
    expect(text).toContain('Reporter email: me@example.com');
    expect(text).not.toContain('Content URL');
  });

  it('describes a file instead of a paste preview', () => {
    const { text } = formatReportEmail({
      ...hosts,
      report,
      item: {
        kind: 'file',
        status: 'live',
        targetUrl: null,
        preview: null,
        file: { name: 'invoice.png', mimeType: 'image/png', size: 1536 },
        creatorPublicId: 'Pub1234567',
      },
    });

    expect(text).toContain('View URL: https://ephemeral.afonso.dev/view/abc1234');
    expect(text).toContain('Kind: file');
    expect(text).toContain('File name: invoice.png');
    expect(text).toContain('File type: image/png');
    expect(text).toContain('File size: 1.5 KB');
    expect(text).toContain('Content URL: https://ephemeralusercontent.demori.xyz/abc1234');
    expect(text).not.toContain('Paste preview');
  });

  it('keeps a purged file’s size and says its name is gone', () => {
    const { text } = formatReportEmail({
      ...hosts,
      report,
      item: {
        kind: 'file',
        status: 'purged',
        targetUrl: null,
        preview: null,
        file: { name: null, mimeType: null, size: 2048 },
        creatorPublicId: null,
      },
    });

    expect(text).toContain('File name: (wiped)');
    expect(text).toContain('File type: (unknown)');
    expect(text).toContain('File size: 2 KB');
  });

  it('says when the key is unknown', () => {
    const { text } = formatReportEmail({ ...hosts, report, item: null });

    expect(text).toContain('unknown key (possible typo)');
  });
});
