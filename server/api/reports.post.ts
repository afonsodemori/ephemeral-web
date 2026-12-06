import { REPORT_HONEYPOT_FIELD, reportSchema } from '#shared/schemas/report';

// Public abuse report. Rules: docs/specs/mvp.md (Limits, Abuse handling).

/** Largest field is 2000 characters of details; JSON escaping can inflate it up to 6×. */
const MAX_BODY_BYTES = 64 * 1024;

// In memory: IPs are never stored. Every POST counts, invalid ones included.
const limiter = createRateLimiter({ limit: 5, windowMs: 60 * 60 * 1000 });

export default defineEventHandler(async (event) => {
  if (!limiter.hit(clientIp(event))) {
    throw createError({ status: 429, message: 'Too many reports. Try again later.' });
  }

  assertBodySize(event, MAX_BODY_BYTES);
  const body = await readBody<Record<string, unknown> | null>(event);

  // Looks like success to the bot, stores nothing.
  const honeypot = body?.[REPORT_HONEYPOT_FIELD];
  if (typeof honeypot === 'string' && honeypot !== '') return { ok: true };

  const parsed = reportSchema.safeParse(body);
  if (!parsed.success) {
    throw createError({ status: 400, message: 'Invalid report.', data: { issues: parsed.error.issues } });
  }

  // Stored even for unknown keys (they may be typos). The response never says whether the key exists.
  const db = useDb();
  const report = insertReport(db, parsed.data);

  try {
    const { appUrl, shortUrl, contentUrl } = useRuntimeConfig(event).public;
    const item = findReportedItem(db, report.itemKey);
    const email = formatReportEmail({ report, item, appUrl, shortUrl, contentUrl });
    if (await sendEmail(email)) markNotified(db, report.id);
  } catch (error) {
    // A failed email doesn't fail the report. Never log the details.
    console.error(`[reports] notification for report #${report.id} failed:`, (error as Error).message);
  }

  return { ok: true };
});
