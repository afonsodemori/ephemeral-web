# File uploads

Planned 2026-12-05. Tracked in the GitHub milestone **File uploads**, one issue per step. Decisions are also logged in [decisions.md](../decisions.md). The MVP rules in [mvp.md](mvp.md) still apply unless this page says otherwise.

## Goal

A **File** tab on the dashboard: drag a file in, get a short URL. The file is stored on disk, served only from the user-content host, and shown on its `/view/:key` page on the app host. It expires, is purged and can be reported like links and pastes.

## Owner decisions

- **Admins only** until the last step (#78), which opens uploads to every signed-in user. Until then `POST /api/files` answers 403 to everyone else, checked through `isAdmin()`.
- **Formats grow step by step**, below. Extras chosen on top of images, documents and video: audio, download-only archives, rendered Markdown. Not planned: HEIC photos, SVG.
- **Unprotected files have a stable direct URL**, `<content-host>/<key>`, until they expire. Embedding them elsewhere (hotlinking) is allowed. Only password-protected files use short-lived signed URLs.
- **No transcoding at first.** Formats that browsers play natively come first; ffmpeg comes late (#77).
- The production user-content host is served directly (DNS only, no CDN proxy). Staging is behind Cloudflare Zero Trust, so a single request there is capped at 100 MB.

## Steps

Order and dependencies. Steps on the same line can run in parallel once their dependency is merged.

| Issue | Step                                                                    | Depends on |
| ----- | ----------------------------------------------------------------------- | ---------- |
| #67   | Store uploaded files and serve them from the user-content host (images) | this spec  |
| #68   | Upload files from the dashboard and view them on `/view/:key`           | #67        |
| #69   | Strip location and camera metadata from uploaded images                 | #67        |
| #70   | Accept PDF and text files, previewed from the user-content host         | #68        |
| #71   | Render Markdown files on the user-content host                          | #70        |
| #72   | Upload large files in chunks, with resume                               | #68        |
| #73   | Accept videos (MP4, WebM) with the browser's player, and HTTP Range     | #72        |
| #74   | Accept audio files with the browser's player                            | #73        |
| #75   | Accept archives as download-only files                                  | #72        |
| #76   | Let creators password-protect files (signed content URLs)               | #73        |
| #77   | Transcode videos with ffmpeg (MOV, MKV, AVI, HEVC), with poster frames  | #73        |
| #78   | Open file uploads to every signed-in user                               | #67–#76    |

Why this order:

- Chunks come before video: one request on staging is capped at 100 MB, a failed large request restarts from zero, and chunks keep the proxy's body limit small.
- Transcoding comes after chunks because the files that need it (phone videos) are the big ones. #77 and #78 can land in either order.
- Password protection comes after video, so the signed-URL lifetime is chosen knowing that video plays over minutes, with Range requests.

## Formats

The class decides how a file is served and its size cap. The type is always detected from the file's leading bytes on the server (Type detection), never taken from the client's MIME type or the extension.

| Class   | Formats                                 | Served as                                | Step |
| ------- | --------------------------------------- | ---------------------------------------- | ---- |
| image   | JPEG, PNG, GIF, WebP, AVIF              | its own type, inline                     | #67  |
| pdf     | PDF                                     | `application/pdf`, inline                | #70  |
| text    | TXT, MD, CSV, JSON, LOG (UTF-8)         | `text/plain; charset=utf-8`, inline      | #70  |
| text    | MD up to 1 MB, rendered                 | an HTML page built by the server, inline | #71  |
| video   | MP4 (not MOV), WebM, up to 100 MB       | its own type, inline, Range              | #73  |
| audio   | MP3, M4A, Ogg (Vorbis, Opus), WAV, FLAC | its own type, inline, Range              | #74  |
| archive | zip, tar, gzip/tgz, bzip2, xz, 7z       | its own type, always `attachment`        | #75  |
| video   | MOV, MKV, AVI, HEVC MP4 → H.264 MP4     | after transcoding                        | #77  |

Not accepted: SVG (it can carry scripts), HTML, executables, a zip named with an executable or script extension (Type detection), anything not listed.

## Data model

Columns added to `items` by #67 (one migration). `file_name` and `mime_type` are payload, and purge and delete wipe them. `file_size` and `uploaded_at` stay:

| Column        | Notes                                                                              |
| ------------- | ---------------------------------------------------------------------------------- |
| `file_name`   | original name, sanitized, as shown and as the download name's base; wiped on purge |
| `file_size`   | bytes; declared on create, the real size once uploaded                             |
| `mime_type`   | detected type, null until the upload is finished; wiped on purge                   |
| `uploaded_at` | null while the bytes are still arriving                                            |

- `file_name` is sanitized on create (`sanitizeFileName()`): the base name only (after the last `/` or `\`), control characters removed, trimmed, at most 255 bytes of UTF-8 cut between characters, `file` if empty.
- An unfinished upload is not live. `isLive()` and its SQL twin `liveCondition()` (`server/utils/items.ts`) gain the rule: a `file` with a null `uploaded_at` is not live.
- The bytes live in `<NUXT_UPLOADS_DIR>/<key>` (`runtimeConfig.uploadsDir`, dev `.data/uploads`). Bytes still arriving live in `<uploadsDir>/.partial/<key>`, on the same filesystem, so finishing is an atomic rename.
- Later columns: transcoding state (#77).

## Upload protocol

Two steps, so the metadata (expiry, custom key, quota, disk space) is checked before any bytes are sent:

1. `POST /api/files` (app host, JSON, signed in, admin until #78): `{ name, size, expiry, expiresAt?, customKey?, password? }`.
   - A password (#76) is hashed with `hashPassword()` before the disk-space and quota checks, so nothing awaits between the quota check and the insert. Only the hash is stored.
   - It runs the same checks as links and pastes: `resolveExpiry()`, `assertCustomKeyAllowed()`, `enforceCreateQuota()`, `insertItem()` (409 on a taken key).
   - It also checks that `size` fits under the largest class cap and that the disk keeps its reserve (Lifecycle and disk).
   - It inserts a pending item (`kind = 'file'`, `uploaded_at` null), which reserves the key, and returns `{ key, chunkSize }`.
2. The bytes, in chunks (#72): our own small protocol, modeled on the core of tus, with no dependency. `chunkSize` is `runtimeConfig.uploadChunkBytes` (env `NUXT_UPLOAD_CHUNK_BYTES`, 10 MiB), sent by `POST /api/files` so the client never hardcodes it. Every size takes the same path: a small file is one chunk. Anything but the creator's own pending file (not disabled, not expired) answers 404, so keys can't be probed.
   - `PATCH /api/files/:key/content`, headers `Upload-Offset: <n>` and `Content-Length`, raw body = the next bytes. The body is streamed and appended to `.partial/<key>`, counted, and never buffered in memory.
     - Checked before the body is read (`checkChunk()`, `server/utils/upload-chunks.ts`), in this order: no `Content-Length` 411, a malformed `Content-Length` or `Upload-Offset` 400, a body over `chunkSize` 413, an `Upload-Offset` other than the current offset 409 (the real offset in the response's `Upload-Offset` header), `offset + length` past the declared size 400. A refused chunk changes nothing.
     - **The offset is the partial file's size on disk**, so there's no column. A chunk cut off mid-request leaves only the bytes that arrived, in order, and the item stays pending. The client asks `HEAD` and continues from there.
     - One request per key at a time: a second `PATCH` while one is in flight answers 409 without an `Upload-Offset` (an in-memory set of keys, released once the partial file is closed) and changes nothing.
     - An intermediate chunk answers 204 with the new `Upload-Offset`.
     - The chunk that completes the file (an empty one too, if the bytes all arrived before a failure) finishes it: the type is detected and checked against the class cap. Images lose their metadata (Metadata), and `file_size` becomes the stripped size. The file is renamed to `<key>`, and `mime_type`, `file_size` and `uploaded_at` are set, in the same tick (so the orphan sweep never sees a finished file whose item isn't live yet). It answers 200 with `{ key, shortUrl, viewUrl, contentUrl, name, size, mimeType, expiresAt, protected }`. The form shows no direct URL for a protected file, since it answers 403 without a signature.
     - A failure while finishing (wrong type or an image the stripper can't read 415, too large for its type 413, tombstoned meanwhile 410) deletes the partial file and tombstones the item. The key stays used, as every key does.
   - `HEAD /api/files/:key/content` answers 204 with `Upload-Offset` (the current offset) and `Upload-Length` (the declared size).
   - The single `PUT` of #67 is gone.
3. In the page (`uploadInChunks()`, `app/utils/upload.ts`): chunks go one after another. After a network error, a 5xx or a 409 without an offset, the client waits 1, 2, 4, 8 and 16 s (5 tries, counted again from zero after each acknowledged chunk), asks `HEAD` for the offset and continues; it shows "Retrying…" meanwhile. After a 409 with an offset, it continues from that offset. Progress is the bytes acknowledged plus the current chunk's progress. Resuming after reloading the page is out of scope.
4. Cancel: `DELETE /api/items/:key` also accepts the owner's pending file (`cancelOwnUpload()`). It tombstones the item (`deleted_at` and `purged_at` set) and deletes the partial file. The form calls it on Cancel, and after any failure it can't resume from.

The hourly task tombstones pending uploads idle for 24 hours and deletes their partial files: no chunk since then (the partial file's `mtime`), or, before the first byte, created before then. A key with a chunk in flight is skipped. Finishing an upload re-checks that the item is still pending, so an upload tombstoned mid-request is discarded, not revived. An intermediate chunk that ends after its item was tombstoned deletes the partial file.

## Type detection

`server/utils/file-types.ts`, pure (unit-tested, no Nitro imports). A hand-written table of magic bytes, with no dependency. It maps each format to a class, a canonical MIME type and a canonical extension.

- PDF: `%PDF-` at offset 0, served as `application/pdf`.
- Text has no magic bytes (`detectTextFile(bytes, name)`, run only when no signature matches). A text file must have an extension on the closed list (`txt`, `md`, `markdown`, `csv`, `tsv`, `json`, `log`, from the declared name, case ignored), contain no NUL byte, and decode as UTF-8 with `TextDecoder('utf-8', { fatal: true })` (a BOM is allowed). It's read whole, only when it fits the 5 MB text cap; a larger file with a text extension gets 413. `.html`, `.svg`, `.xml` and `.js` are never text (415), even as valid UTF-8.
- Text is stored as `text/plain` and always served as `text/plain; charset=utf-8`. Its canonical extension is its own from the list: `notes.md` stays `notes.md`.
- MP4 (#73): an `ftyp` box at offset 4 whose **major brand** is on the allowlist `isom`, `iso2`, `iso4`, `iso5`, `iso6`, `mp41`, `mp42`, `avc1`, `dash`, `M4V `. Served as `video/mp4`, downloaded as `.mp4`. An `ftyp` with an `avif`/`avis` brand is matched first and stays an image; `M4A ` is audio (below). Any other brand is refused (HEIC's `heic`, a camera's own brand).
- WebM (#73): the EBML magic `1A 45 DF A3`, then the EBML header's elements are walked (IDs and sizes are EBML variable-length integers) to its DocType element `0x4282`, which must be `webm` (trailing NULs dropped). Served as `video/webm`.
- **No codec check.** Without ffprobe, the server can't see the codec inside an MP4: H.264 plays everywhere, HEVC only where the browser and OS support it. #77 probes and converts.
- Videos that browsers don't all play get their own 415, "This video format isn't supported yet. Upload an MP4 or WebM." (`isUnsupportedVideo()`): MOV (major brand `qt  `, the iPhone's default), 3GP (`3g…`), Matroska (DocType `matroska`) and AVI (`RIFF…AVI `). They're checked only after text detection fails. #77 converts them. Every other unknown file gets the 415 that lists the accepted formats.
- Audio (#74), class `audio`, cap 100 MB. Every format plays in the browser's own `<audio>`, so nothing is transcoded. Tags (ID3 artist, album, cover art) stay as uploaded: they're not location data, and the uploader chose them.

  | Format | Detection                                                                                                                                                                                                                                                   | Served as, downloaded as |
  | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
  | MP3    | an ID3v2 tag (`ID3`, major version 2 to 4, revision not `FF`, the 4 size bytes below `80`), or an MPEG audio frame header at offset 0: sync `FF Ex`/`FF Fx`, version not the reserved `01`, layer III, bitrate index not `1111`, sample-rate index not `11` | `audio/mpeg`, `.mp3`     |
  | M4A    | an `ftyp` box with major brand `M4A `                                                                                                                                                                                                                       | `audio/mp4`, `.m4a`      |
  | Ogg    | `OggS`, version 0, and the first packet (after the page's segment table) starts with `01 vorbis` or `OpusHead`. Ogg Theora (video), Ogg FLAC and Speex get the 415 that lists the formats                                                                   | `audio/ogg`, `.ogg`      |
  | WAV    | `RIFF`, 4 bytes, `WAVE`                                                                                                                                                                                                                                     | `audio/wav`, `.wav`      |
  | FLAC   | `fLaC`                                                                                                                                                                                                                                                      | `audio/flac`, `.flac`    |

  An audio-only MP4 whose major brand is a video one (`isom`, `mp42`: what some Android recorders write) stays `video/mp4` and plays in `<video>`. Not accepted: AAC in ADTS (`.aac`, its frame header has layer `00`), Opus in WebM (a WebM is a video), MIDI, AIFF.

- Archives (#75), class `archive`, cap 100 MB. Download only: never extracted, listed or previewed, always served as `attachment`, so zip bombs don't apply. The signature table checks tar first: a tar starts with its first entry's name, which may look like another signature (`GIF89a.txt`).

  | Format | Detection                                                                                                                                                              | Served as, downloaded as                                    |
  | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
  | zip    | `50 4B 03 04` (a local file header) or `50 4B 05 06` (an empty zip)                                                                                                    | `application/zip`, its own extension (below)                |
  | gzip   | `1F 8B 08` (deflate, the only method gzip defines)                                                                                                                     | `application/gzip`, `.gz`, or `.tgz` / `.tar.gz` kept       |
  | bzip2  | `BZh`, a block size `1`–`9`, then the block magic `31 41 59 26 53 59` or the end-of-stream magic `17 72 45 38 50 90`. `BZh` alone is printable: a text file stays text | `application/x-bzip2`, `.bz2`, or `.tbz2` / `.tar.bz2` kept |
  | xz     | `FD 37 7A 58 5A 00`                                                                                                                                                    | `application/x-xz`, `.xz`, or `.txz` / `.tar.xz` kept       |
  | 7z     | `37 7A BC AF 27 1C`                                                                                                                                                    | `application/x-7z-compressed`, `.7z`                        |
  | tar    | `ustar\0` (POSIX) or `ustar  \0` (GNU) at offset 257, so at least 263 bytes are read                                                                                   | `application/x-tar`, `.tar`                                 |

  Zip-based formats (docx, xlsx, odt, epub, kmz, apk, jar, …) are zips by their bytes, and the bytes can't tell a document from an app. A zip keeps its own extension (`report.docx`) or gets `.zip` without one, except when its last extension (case ignored) is on `EXECUTABLE_ZIP_EXTENSIONS` (`shared/utils/files.ts`: apps and packages such as `apk`, `jar`, `ipa`, `msix`, `crx`; web pages and HTML applications such as `html`, `svg`, `hta`, `mht`; executables, scripts and shortcuts such as `exe`, `bat`, `ps1`, `js`, `sh`, `lnk`, `url`). Those get a 415 that lists every refused extension, so a file is never served under a name the OS installs or runs. `page.html.zip` is accepted, `archive.zip.html` isn't. Renaming before upload gets around it; reading the zip's own file names is #78.

- Download name: the sanitized original name (no path separators or control characters, at most 255 bytes) with the canonical extension of the detected type. `photo.png` that is really a JPEG is downloaded as `photo.jpg`. An extension already before the replaced one isn't doubled: `site.7z.zip` that is a 7z is downloaded as `site.7z`.
- `Content-Disposition` carries the name as an ASCII fallback plus `filename*=UTF-8''…` (RFC 5987). Names never appear in URLs or logs.

## Metadata

#69. `server/utils/image-metadata.ts`, pure (unit-tested, no Nitro imports). Once an image's bytes are in, `stripImageMetadata()` drops its metadata blocks and copies every other byte as is: no re-encoding, so no quality loss and no dependency. It runs in memory (images are at most 20 MB) and the result replaces the partial file before the rename.

| Format | Dropped                                                                                                    | Kept                                                                                         |
| ------ | ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| JPEG   | APP1 (Exif, XMP), APP3–APP13 (APP13: Photoshop/IPTC), APP15, COM, APP2 that isn't `ICC_PROFILE` (e.g. MPF) | APP0 (JFIF), APP2 `ICC_PROFILE`, APP14 (Adobe), every non-APP marker, everything from SOS on |
| PNG    | `eXIf`, `tEXt`, `zTXt`, `iTXt`, `tIME`                                                                     | every other chunk (`iCCP`, `sRGB`, `gAMA`, `pHYs`, APNG's `acTL`/`fcTL`/`fdAT`…)             |
| WebP   | `EXIF`, `XMP ` (their `VP8X` flags are cleared, the RIFF size rewritten)                                   | every other chunk (`ICCP`, `ANIM`, `ANMF`…)                                                  |
| GIF    | comment extensions, the `XMP DataXMP` application extension                                                | every other block (the `NETSCAPE2.0`/`ANIMEXTS1.0` loop extension…)                          |

- **Orientation:** if a JPEG's Exif has an Orientation other than 1, a minimal APP1 Exif segment holding only that tag is written back after APP0, so phone photos don't show rotated.
- **A malformed file is refused:** if the structure can't be walked (a truncated JPEG, a bad PNG chunk length), the upload fails with 415 "This image couldn't be read." and the item is tombstoned. A broken Exif inside an APP1 doesn't refuse the image: the segment is dropped anyway, without its Orientation. A GIF that ends between blocks without its trailer is accepted (encoders often leave it out).
- **AVIF passes through unchanged.** Removing its Exif item would mean rewriting the `iloc` offsets, which isn't worth it for a format cameras rarely produce.
- Bytes after a JPEG's or PNG's end (after the first scan, after `IEND`) and a GIF's trailer are copied as they are. Bytes past a WebP's RIFF size are left out.
- The File tab says so: "Location and camera details are removed from JPEG, PNG, WebP and GIF photos."

## User-content host

`GET` and `HEAD /<key>` on the content host (`handleContentKey()`, called from the host middleware's content branch). `/robots.txt` and `/health.json` stay as they are, and every other path stays a plain-text 404.

- Unknown key, or a key that isn't a file: plain-text 404. Not live: plain-text 410, also when the bytes are missing on disk. The content host never renders the app or the short host's branded page.
- The download name is in `Content-Disposition` as an ASCII fallback (accents dropped, anything else non-ASCII, `"` and `\` become `_`) plus `filename*=UTF-8''…`.
- Headers on every file:

| Header                         | Value                                                                                         |
| ------------------------------ | --------------------------------------------------------------------------------------------- |
| `Content-Type`                 | the detected type (`text/plain; charset=utf-8` for the text class)                            |
| `X-Content-Type-Options`       | `nosniff`                                                                                     |
| `Content-Security-Policy`      | `sandbox; default-src 'none'; frame-ancestors 'none'`; video and audio add `media-src 'self'` |
| `Content-Disposition`          | `inline` for image, pdf, text, video, audio; `attachment` for archives and `?download`        |
| `Cache-Control`                | `private, max-age=300` (never in a shared cache); `no-store` for protected files              |
| `X-Robots-Tag`                 | `noindex, nofollow`                                                                           |
| `Referrer-Policy`              | `no-referrer`                                                                                 |
| `Cross-Origin-Resource-Policy` | `cross-origin` (the app host, another site, embeds the files)                                 |
| `Content-Length`               | the file size; the range's length for a 206                                                   |
| `Accept-Ranges`                | `bytes` (#73)                                                                                 |
| `Last-Modified`                | `uploaded_at`, as an HTTP date (#73)                                                          |

- `frame-ancestors 'none'`: no site frames a file, the app included.
- Video and audio add `media-src 'self'` (decisions.md 2026-12-07). Opened directly, the file becomes a media document that inherits the header, and its player fetches the same URL again (Range requests to seek, or to reach an MP4's `moov` box at the end). With only `default-src 'none'`, the browser blocks those fetches and the file doesn't play. `'self'` is the user-content host, and there are still no scripts. The rule follows the class, `?download` included.
- PDFs keep `sandbox`: the owner's check (#70, decisions.md 2026-12-06) found that every tested browser renders a PDF top-level with this header, while framed PDFs were blocked or only partly shown. So PDFs are opened, never framed, and need no exception.
- Markdown (#71): a text file named `.md` or `.markdown`, at most 1 MB (`MARKDOWN_RENDER_MAX_BYTES`, `rendersAsMarkdown()` in `shared/utils/files.ts`), is sent as a page rendered on the server (Rendered Markdown, below). `?raw` sends its source as `text/plain; charset=utf-8`, inline, and `?download` the `.md` as an attachment, both with the headers above. A larger Markdown file is served as plain text, so a request's time stays bounded.
- Range requests (#73), below: browsers seek in a video with them, and Safari won't play video or audio without them.

### Range requests

#73. Every file's bytes answer a `Range` header, whatever the class (it also helps large PDFs and resumed downloads). `parseRange(header, size)` and `ifRangeMatches()` in `server/utils/http-range.ts`, pure (unit-tested, no Nitro imports), follow RFC 9110:

- A single range in any form (`bytes=a-b`, `bytes=a-`, `bytes=-n`) answers **206** with `Content-Range: bytes a-b/size`, the range's `Content-Length` and every header of the table above. The bytes are streamed from the open file with `createReadStream({ start, end })`. An end past the file is clamped to its last byte, and a suffix longer than the file is the whole file.
- Unsatisfiable (a start at or past the size, or `bytes=-0`) answers **416** with `Content-Range: bytes */size` and a plain-text body.
- Several ranges, another unit, bad syntax or a start after the end: the header is ignored and the whole file is sent with **200**, as RFC 9110 allows.
- `If-Range`: the range is honored only when its value is exactly the `Last-Modified` sent. The content host sends no ETag, so an entity tag never matches: the client gets the whole file.
- `HEAD` with a `Range` answers the same status and headers as `GET` would (206, 416), without a body.
- `Cache-Control: private, max-age=300` stays, so a browser reuses what it already fetched while seeking. Production's content host has no CDN: video bandwidth comes from the server.
- A rendered Markdown page isn't the file's bytes: it ignores `Range` (200) and sends neither `Accept-Ranges` nor `Last-Modified`. Its `?raw` and `?download` answer ranges like any file.

### Rendered Markdown

#71. `renderMarkdownPage({ source, title })` in `server/utils/markdown-page.ts`, pure (unit-tested, no Nitro imports), with `markdown-it` (CommonMark plus tables and strikethrough).

- Options: `html: false` (raw HTML in the source is escaped, never passed through), `linkify: true`, `typographer: false`, `breaks: false`. markdown-it's default `validateLink` refuses `javascript:`, `vbscript:`, `file:` and non-image `data:` URLs. No HTML sanitizer: with HTML off there's nothing for one to remove, and the CSP allows no scripts as a second layer.
- Links get `target="_blank" rel="noopener noreferrer nofollow ugc"`.
- Images are never loaded: `![alt](url)` becomes a plain link labeled with the alt text (or "image"). A remote image would tell the file's author who viewed it, and when. The CSP has no `img-src`, so nothing would load anyway.
- The page is self-contained: `<meta charset>`, the viewport meta, the escaped file name as `<title>`, one inline `<style>`. Readable width (72ch), monospace code blocks with horizontal scroll, bordered tables. CSS system colors (`Canvas`, `CanvasText`, `LinkText`, `GrayText`) with `color-scheme: light dark`, so it follows the device's mode with no hex values. A leading BOM is dropped before rendering.
- Headers differ from the table above in four places:
  - `Content-Type: text/html; charset=utf-8`, and `Content-Length` is the page's size.
  - `Content-Security-Policy: sandbox allow-popups allow-popups-to-escape-sandbox; default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'`. `allow-popups` lets the `target="_blank"` links open, `-to-escape-sandbox` opens them as normal pages. No scripts, and never framed.
  - No `Content-Disposition`: inline is the default, and the page isn't the `.md` file a save would name.
  - No `Accept-Ranges` or `Last-Modified`, and a `Range` is ignored (Range requests).

## Viewing on the app host

`/view/:key` (public, noindex) shows the file's name, size, expiry, "Copy link", "Copy direct link" (unprotected only), "Download" (`<content-url>?download`, or `&download` after a signed URL) and "Report". A protected file shows only the unlock form until it's unlocked (Password-protected files). The content itself comes from the content host only:

| Class   | On the view page                                                                                    |
| ------- | --------------------------------------------------------------------------------------------------- |
| image   | `<img>` from the content URL                                                                        |
| pdf     | a file card, plus Open (the content URL in a new tab, `rel="noopener noreferrer"`) and Download     |
| text    | a file card, plus Open and Download; rendered Markdown also gets Raw (`<content-url>?raw`, new tab) |
| video   | `<video controls preload="metadata" playsinline>`, the browser's own player (below)                 |
| audio   | `<audio controls preload="metadata">`, the browser's own player (below)                             |
| archive | a file card (archive icon, name, size, format such as "ZIP archive"), Download as the main button   |

Video (#73): the browser's own player, no library (Plyr and Vidstack only pay off with adaptive streaming, which is out of scope) and no autoplay. Full width, at most the viewport's height. Inside the element, a Download link is the fallback for a browser without `<video>`. Below it, since there's no codec check: "If the video doesn't play, download it."

Audio (#74): the browser's own player, full width, no library and no autoplay, with a Download link inside the element as the fallback. Every accepted format plays in current Chrome, Firefox and Safari: Safari plays Ogg Vorbis and Ogg Opus since 18.4 (macOS Sequoia 15.4, iOS 18.4), so the page has no Safari note (decisions.md, 2026-12-06).

The app never frames user content (`frame-ancestors 'none'`): framed PDFs were blocked or only partly shown in the tested browsers, mobile included, and text follows the same rule, rendered Markdown included (decisions.md, 2026-12-06, #71). Open shows the file on the content host in a new tab.

OG meta stays generic ("File · Ephemeral", "A file shared with Ephemeral."): never the name, the image or the key.

`GET /api/items/:key` returns file metadata (`name`, `size`, `mimeType`, `contentUrl`) for an unprotected file. For a protected one it returns only `{ key, kind: 'file', protected: true, createdAt, expiresAt }`. `GET /api/items` lists files with their name, size and type.

## Password-protected files

#76. Creators can set a password on a file, like on links and pastes (#59), with the same rules (`shared/utils/password.ts`, `shared/schemas/password.ts`). The unlock endpoint can't hand out content directly: the bytes come from another host.

- Cookies wouldn't work here: the content host is cross-site from the app, and browsers block third-party cookies.
- **Before unlocking**, `GET /api/items/:key` returns metadata only: `{ key, kind: 'file', protected: true, createdAt, expiresAt }`. No name, size or type: a file name can be as revealing as the content ("salary-2026.pdf"). The view page server-renders the unlock form ("This file is password protected"), with no content URL and no name.
- **Unlocking**: `POST /api/items/:key/unlock` (same rate limits, same 404/410/403 rules as #59) returns `{ kind: 'file', name, size, mimeType, contentUrl, contentUrlExpiresAt }`, where `contentUrl` is a **signed content URL**: `<content-host>/<key>?exp=<unix seconds>&sig=<base64url HMAC-SHA256(k, "<key>.<exp>")>`.
- **The signing key `k`** is HKDF-SHA256 of the app secret (`runtimeConfig.appSecret`, `NUXT_APP_SECRET`, the secret the session is sealed with), info `ephemeral:content-url:v1`, 32 bytes, derived once per process. There's no new secret. Rotating the app secret also invalidates live signed URLs, which is fine for URLs this short-lived. `server/utils/content-signing.ts` is pure (unit-tested, no Nitro imports): `deriveContentKey()`, `signContentUrl()`, `verifyContentSignature()`.
- **Lifetime: 4 hours** (`CONTENT_URL_TTL_SECONDS`), so a long video plays to the end with Range requests. `exp = min(now + 4 h, expiresAt)`, in whole seconds rounded down: never past the item's expiry. The signature covers the key and `exp` only, so `&download` and `&raw` can be appended.
- **On the content host**, a protected file needs a valid signature, `?download` and `?raw` included. A missing, malformed, invalid or expired one answers **403**, plain text: "This link has expired or is invalid. Open the item's page again." `exp` must be digits only and `sig` 43 base64url characters; the signatures are compared with `timingSafeEqual` once their lengths match. The check comes after 404 (unknown) and 410 (not live). Served files get `Cache-Control: private, no-store` instead of `max-age=300`; `Referrer-Policy: no-referrer` (already set) keeps the signed URL out of `Referer` when a PDF links elsewhere. Unprotected files ignore `exp` and `sig`.
- **After unlocking**, the view page shows the same preview as an unprotected file (image, Open for PDFs and text, video, audio, archive card), from the signed URL, and no "Copy direct link". Nothing about an unlock is remembered: every visit asks again, the owner included.
- **The trade-off**: a signed URL is a bearer token until it expires. The File tab says so under the password field: "Anyone with the file's unlocked address can open it for up to 4 hours." Revoking one early, per-visitor tokens and encryption at rest are out of scope.
- Purge and delete wipe `password_hash` with the rest of the payload, as for links and pastes.

## Transcoding

#77. ffmpeg from Debian's packages in the image's runtime stage, the devcontainer and CI. It's the only system dependency in this plan.

- One in-process worker, one job at a time, with limited threads and a timeout. Jobs are re-queued after a restart.
- The process is spawned without a shell, with `-nostdin`, file-only protocols and the input format forced from the detected type.
- H.264 that browsers already play is only remuxed (`-c copy -movflags +faststart`). Everything else becomes H.264 and AAC in MP4, at most 1080p.
- `-map_metadata -1` drops GPS and device data from phone videos. A poster frame is written for `<video poster>`.
- The item stays "Processing…" (not live) until its job finishes. A failed job tombstones the item.

## Limits

Sizes, one constant table in `shared/utils/files.ts`, checked on create (declared size) and again once the bytes are in (real size):

| Class   | Cap    |
| ------- | ------ |
| image   | 20 MB  |
| pdf     | 50 MB  |
| text    | 5 MB   |
| video   | 100 MB |
| audio   | 100 MB |
| archive | 100 MB |

- Since chunks (#72), the largest single request is the chunk size (10 MiB), whatever the cap.
- Expiry, custom keys and the create quota follow the MVP rules for the creator's role. Files count toward the same quota.
- #78 adds caps by role and a per-user storage quota (the sum of live `file_size`).

## Lifecycle and disk

- Purge, owner delete and the abandoned-upload cleanup tombstone the row as before and also delete the file. `purgeExpired()` returns the keys of the purged files, so the task can unlink them.
- After each run, the hourly task removes orphans, for example after a crash between the DB update and the unlink: finished files whose item isn't live, and partial files whose item isn't pending. It logs counts only.
- Disabled files keep their bytes until they expire, as evidence, like disabled pastes, but the content host answers 410 at once. The runbook explains how to delete a file's bytes immediately when the content must not stay on disk.
- The database and the uploads share `/data`. Every create checks free space with `fs.statfs` and refuses a file that would leave less than a fixed reserve (2 GiB), so uploads can never fill the disk under SQLite.
- Dev only: `.data/` sits on the bind mount, which is case-insensitive on macOS, so two keys that differ only in case would share one file there. Production's filesystem is case-sensitive.

## Server requirements

To add to [deployment.md](../deployment.md) by the step that needs them:

- Reverse proxy, app host: `client_max_body_size` at least the largest single request: 25 MB while only images are accepted (#67), 55 MB once PDFs are (#70), then a little above the chunk size (`16m`) since #72. The default (1 MB) refuses every upload. Timeouts must allow slow uploads.
- Staging: the content host is behind Zero Trust, and the app embeds it cross-site, where the access cookie (SameSite=Lax) isn't sent. #68 checks it. The content host's access policy likely needs SameSite=None or a bypass.
- Backups now include the uploads folder, much larger than the database.
- Content host (#73): the proxy passes `Range` and `If-Range` to the app and returns its 206 and 416 answers unchanged. Video is served from the server's own bandwidth (no CDN in production).
- #77: the image grows by ffmpeg (a few hundred MB), and transcoding uses CPU for minutes per video.

## Out of scope

- Paste raw view on the content host, an admin UI, malware scanning (weighed in #78), adaptive streaming (HLS/DASH), HEIC, thumbnails other than video posters, resuming an upload after reloading the page, object storage.
