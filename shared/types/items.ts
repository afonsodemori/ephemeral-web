/** The three kinds of item, in one key namespace (docs/specs/items.md). */
export type ItemKind = 'link' | 'paste' | 'file';

/** A video's transcoding job (#77): null for a video without a picture, which gets none. */
export type TranscodeStatus = 'queued' | 'running' | 'done' | 'failed';

/**
 * A video's versions (#77, docs/specs/files.md, Transcoding). The original is the file's own
 * `contentUrl`; every video with a picture also gets a transcoded H.264 MP4 and a poster.
 */
export interface VideoInfo {
  status: TranscodeStatus | null;
  /** Whether every browser plays the original, so the page plays it while the transcoded version is made. */
  originalPlayable: boolean;
  /**
   * An MP4 or WebM original's RFC 6381 codecs (`hvc1.1.6.L120.B0,mp4a.40.2`): the page asks the
   * visitor's browser (`canPlayType`) whether it plays the original before the transcoded version is ready.
   */
  originalCodecs: string | null;
  /** Whether a transcoded version is made. False for an MP4 every browser already plays as it is. */
  transcodes: boolean;
  /** Once the job is done: the MP4's size and URL (`<content-url>?transcoded`). */
  transcoded: { size: number; contentUrl: string } | null;
  /** Once written: `<content-url>?poster`. */
  posterUrl: string | null;
}

/**
 * The start of a text file (#102), shown escaped on the view page: at most `TEXT_PREVIEW_MAX_BYTES`,
 * cut at a character boundary. `truncated` when the file is longer.
 */
export interface TextPreview {
  text: string;
  truncated: boolean;
}

/** An item as `GET /api/items` lists it on the dashboard. */
export interface DashboardItem {
  key: string;
  kind: ItemKind;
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
  /** Videos only: their transcoding job. */
  transcodeStatus: TranscodeStatus | null;
  createdAt: string;
  expiresAt: string | null;
}

/** What every `GET /api/items/:key` response carries. */
interface ViewMeta {
  key: string;
  createdAt: string;
  expiresAt: string | null;
  /** Whether the signed-in user created it: the page then offers Delete instead of Report. */
  owned: boolean;
}

/**
 * `GET /api/items/:key`, read by the view page. Content only for an unprotected paste, metadata for an
 * unprotected file. A protected item, a file included, gets neither (no name, size or type), except for
 * its owner, who gets `unlocked`, as if they had typed the password. An unprotected link is shown only
 * to its owner: anyone else gets a 404 (the short host redirects them).
 */
export type ViewItem =
  | (ViewMeta & {
      kind: ItemKind;
      protected: true;
      /** The owner's only: the payload the unlock would return. */
      unlocked?: UnlockedItem;
    })
  | (ViewMeta & { kind: 'link'; protected: false; targetUrl: string })
  | (ViewMeta & {
      kind: 'paste';
      protected: false;
      content: string;
      /** Rendered as Markdown on the user-content host (#102): the page offers Preview. */
      markdown: boolean;
      /** `<content-host>/<key>`: Preview (Markdown), Raw (`?raw`) and Download (`?download`). */
      contentUrl: string;
    })
  | (ViewMeta & {
      kind: 'file';
      protected: false;
      name: string;
      size: number;
      mimeType: string;
      /** `<content-host>/<key>`: the bytes are served only there. */
      contentUrl: string;
      /** Videos only. */
      video?: VideoInfo;
      /** Text files only, unless their bytes are missing. */
      textPreview?: TextPreview;
    });

/** `POST /api/items/:key/unlock`. */
export type UnlockedItem =
  | { kind: 'link'; targetUrl: string }
  | {
      kind: 'paste';
      content: string;
      markdown: boolean;
      /** `<content-host>/<key>?exp=…&sig=…`, like a file's: a bearer token until `contentUrlExpiresAt`. */
      contentUrl: string;
      contentUrlExpiresAt: string;
    }
  | {
      kind: 'file';
      name: string;
      size: number;
      mimeType: string;
      /** `<content-host>/<key>?exp=…&sig=…`: a bearer token until `contentUrlExpiresAt` (at most 4 hours). */
      contentUrl: string;
      contentUrlExpiresAt: string;
      /** Videos only, with signed URLs too. */
      video?: VideoInfo;
      /** Text files only, unless their bytes are missing. */
      textPreview?: TextPreview;
    };
