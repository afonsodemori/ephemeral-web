import type { DashboardItem } from '#shared/types/items';

// The signed-in user's live items, newest first, for the dashboard.
export default defineEventHandler(async (event): Promise<DashboardItem[]> => {
  const user = await requireUser(event);
  setResponseHeader(event, 'Cache-Control', 'no-store');
  const config = useRuntimeConfig(event).public;

  return listLiveItems(useDb(), user.id).map((item) => ({
    key: item.key,
    kind: item.kind,
    shortUrl: shortUrlFor(config, item.key),
    targetUrl: item.targetUrl,
    preview: item.preview,
    protected: item.protected,
    fileName: item.fileName,
    fileSize: item.fileSize,
    mimeType: item.mimeType,
    transcodeStatus: item.transcodeStatus,
    createdAt: item.createdAt.toISOString(),
    expiresAt: item.expiresAt?.toISOString() ?? null,
  }));
});
