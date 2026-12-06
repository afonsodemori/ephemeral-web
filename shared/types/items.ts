/** An item as `GET /api/items` lists it on the dashboard. */
export interface DashboardItem {
  key: string;
  kind: 'link' | 'paste' | 'file';
  shortUrl: string;
  /** Links only. */
  targetUrl: string | null;
  /** Pastes only: the first 100 characters, plus `…` if longer. */
  preview: string | null;
  /** Password-protected. */
  protected: boolean;
  /** Files only: the sanitized original name, the size in bytes and the detected type. */
  fileName: string | null;
  fileSize: number | null;
  mimeType: string | null;
  createdAt: string;
  expiresAt: string | null;
}

/** `GET /api/items/:key`, read by the view page. Content only for an unprotected paste, metadata for a file. */
export type ViewItem =
  | { key: string; kind: 'link' | 'paste'; protected: true; createdAt: string; expiresAt: string | null }
  | { key: string; kind: 'paste'; protected: false; content: string; createdAt: string; expiresAt: string | null }
  | {
      key: string;
      kind: 'file';
      protected: false;
      name: string;
      size: number;
      mimeType: string;
      /** `<content-host>/<key>`: the bytes are served only there. */
      contentUrl: string;
      createdAt: string;
      expiresAt: string | null;
    };

/** `POST /api/items/:key/unlock`. */
export type UnlockedItem = { kind: 'link'; targetUrl: string } | { kind: 'paste'; content: string };
