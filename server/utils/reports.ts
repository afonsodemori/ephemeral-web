import { eq, lt } from 'drizzle-orm';
import { items, reports, users, type Item, type Report } from '../db/schema';
import type { Db } from '../db/client';
import type { ReportData } from '../../shared/schemas/report';
import { formatBytes } from '../../shared/utils/files';
import { contentUrlFor, shortUrlFor, viewUrlFor } from '../../shared/utils/item-urls';
import { isLive } from './items';

// Abuse reports. Spec: docs/specs/abuse.md (Abuse handling). Runbook: docs/operations.md.

/** Characters of a paste quoted in the notification email. */
export const REPORT_PREVIEW_CHARS = 500;

export type NewReportData = Omit<ReportData, 'reporterEmail'> & { reporterEmail?: string };

export function insertReport(db: Db, data: NewReportData, now = new Date()): Report {
  return db
    .insert(reports)
    .values({
      itemKey: data.itemKey,
      reason: data.reason,
      details: data.details,
      reporterEmail: data.reporterEmail ?? null,
      createdAt: now,
    })
    .returning()
    .get();
}

export function markNotified(db: Db, id: number, now = new Date()): void {
  db.update(reports).set({ notifiedAt: now }).where(eq(reports.id, id)).run();
}

/** Deletes reports created before `cutoff`. Returns how many. */
export function deleteReportsBefore(db: Db, cutoff: Date): number {
  return db.delete(reports).where(lt(reports.createdAt, cutoff)).run().changes;
}

/** `pending`: a file whose bytes haven't all arrived yet. */
export type ItemStatus = 'live' | 'pending' | 'expired' | 'disabled' | 'deleted' | 'purged';

export interface ReportedItem {
  kind: Item['kind'];
  status: ItemStatus;
  targetUrl: string | null;
  /** First `REPORT_PREVIEW_CHARS` characters of a paste, plus `…` if longer. */
  preview: string | null;
  /** Files only. Name and type are wiped on purge, the size stays. */
  file: { name: string | null; mimeType: string | null; size: number | null } | null;
  /** The creator's `users.public_id`, or null once the creator is wiped (purge, delete). */
  creatorPublicId: string | null;
}

function statusOf(
  item: Pick<Item, 'kind' | 'uploadedAt' | 'expiresAt' | 'disabledAt' | 'deletedAt' | 'purgedAt'>,
  now: Date,
): ItemStatus {
  if (isLive(item, now)) return 'live';
  if (item.deletedAt) return 'deleted';
  if (item.purgedAt) return 'purged';
  if (item.disabledAt) return 'disabled';
  if (item.expiresAt !== null && item.expiresAt <= now) return 'expired';
  return 'pending';
}

/** What the operator needs to judge a report, or null for an unknown key. */
export function findReportedItem(db: Db, key: string, now = new Date()): ReportedItem | null {
  const row = db
    .select({ item: items, creatorPublicId: users.publicId })
    .from(items)
    .leftJoin(users, eq(items.createdBy, users.id))
    .where(eq(items.key, key))
    .get();
  if (!row) return null;

  const { item, creatorPublicId } = row;
  const content = item.content;
  return {
    kind: item.kind,
    status: statusOf(item, now),
    targetUrl: item.targetUrl,
    preview:
      content === null
        ? null
        : content.length > REPORT_PREVIEW_CHARS
          ? `${content.slice(0, REPORT_PREVIEW_CHARS)}…`
          : content,
    file: item.kind === 'file' ? { name: item.fileName, mimeType: item.mimeType, size: item.fileSize } : null,
    creatorPublicId,
  };
}

interface ReportEmailInput {
  report: Pick<Report, 'id' | 'itemKey' | 'reason' | 'details' | 'reporterEmail'>;
  item: ReportedItem | null;
  appUrl: string;
  shortUrl: string;
  contentUrl: string;
}

/** The operator's notification for a new report. Plain text. */
export function formatReportEmail({ report, item, appUrl, shortUrl, contentUrl }: ReportEmailInput) {
  const { host } = new URL(appUrl);
  const key = report.itemKey;
  const lines = [
    `Abuse report #${report.id} on ${host}`,
    '',
    `Key: ${key}`,
    `Short URL: ${shortUrlFor({ shortUrl }, key)}`,
  ];

  if (!item) {
    lines.push('Item: unknown key (possible typo)');
  } else {
    if (item.kind !== 'link') lines.push(`View URL: ${viewUrlFor({ appUrl }, key)}`);
    lines.push(`Kind: ${item.kind}`, `Status: ${item.status}`);
    if (item.creatorPublicId !== null) {
      lines.push(`Creator: account ${item.creatorPublicId}`);
    } else {
      lines.push('Creator: unknown (wiped)');
    }
    if (item.targetUrl) lines.push(`Target: ${item.targetUrl}`);
    if (item.file) {
      const { name, mimeType, size } = item.file;
      lines.push(
        `File name: ${name ?? '(wiped)'}`,
        `File type: ${mimeType ?? '(unknown)'}`,
        `File size: ${size === null ? '(unknown)' : formatBytes(size)}`,
        `Content URL: ${contentUrlFor({ contentUrl }, key)}`,
      );
    }
    if (item.preview !== null) lines.push('', 'Paste preview:', item.preview);
  }

  lines.push(
    '',
    `Reason: ${report.reason}`,
    `Reporter email: ${report.reporterEmail ?? '(none)'}`,
    '',
    'Details:',
    report.details,
    '',
    'Runbook: docs/operations.md',
  );

  return { subject: `[ephemeral ${host}] Abuse report: ${report.reason} ${key}`, text: lines.join('\n') };
}
