/** An item as `GET /api/items` lists it on the dashboard. */
export interface DashboardItem {
  key: string;
  kind: 'link' | 'paste' | 'file';
  shortUrl: string;
  /** Links only. */
  targetUrl: string | null;
  /** Pastes only: the first 100 characters, plus `…` if longer. */
  preview: string | null;
  createdAt: string;
  expiresAt: string | null;
}
