import { describe, expect, it } from 'vitest';
import { isLive } from '../../server/utils/items';

const now = new Date('2026-12-02T12:00:00Z');
const later = new Date(now.getTime() + 60_000);
const earlier = new Date(now.getTime() - 60_000);

const live = {
  kind: 'link' as 'link' | 'file',
  uploadedAt: null as Date | null,
  expiresAt: later,
  disabledAt: null,
  deletedAt: null,
  purgedAt: null,
};

describe('isLive', () => {
  it.each([
    ['expires later', live, true],
    ['has no expiry (persistent)', { ...live, expiresAt: null }, true],
    ['expired', { ...live, expiresAt: earlier }, false],
    ['expires exactly now', { ...live, expiresAt: now }, false],
    ['is disabled', { ...live, disabledAt: earlier }, false],
    ['is deleted', { ...live, deletedAt: earlier }, false],
    ['is purged', { ...live, purgedAt: earlier }, false],
    ['is persistent but disabled', { ...live, expiresAt: null, disabledAt: earlier }, false],
    ['is a file still uploading', { ...live, kind: 'file' as const }, false],
    ['is an uploaded file', { ...live, kind: 'file' as const, uploadedAt: earlier }, true],
    [
      'is an uploaded file that expired',
      { ...live, kind: 'file' as const, uploadedAt: earlier, expiresAt: earlier },
      false,
    ],
  ])('item that %s → %s', (_, item, expected) => {
    expect(isLive(item, now)).toBe(expected);
  });
});
