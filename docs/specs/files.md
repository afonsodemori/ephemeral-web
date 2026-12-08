# File uploads

Planned 2026-12-05. Tracked in the GitHub milestone **File uploads**, one issue per step. Decisions are also logged in [decisions.md](../decisions.md). The MVP rules in [mvp.md](mvp.md) still apply unless this page says otherwise.

## Goal

A **File** tab on the dashboard: drag a file in, get a short URL. The file is stored on disk, served only from the user-content host, and shown on its `/view/:key` page on the app host. It expires, is purged and can be reported like links and pastes.

## Owner decisions

- **Admins only** until the last step (#78), which opens uploads to every signed-in user. Until then `POST /api/files` answers 403 (`uploads_admin_only`) to everyone else, checked through `isAdmin()`.
- **Formats grow step by step**, below. Extras chosen on top of images, documents and video: audio, download-only archives, rendered Markdown. Not planned: HEIC photos, SVG.
- **Unprotected files have a stable direct URL**, `<content-host>/<key>`, until they expire. Embedding them elsewhere (hotlinking) is allowed. Only password-protected files use short-lived signed URLs.
- **No transcoding at first.** Formats that browsers play natively come first; ffmpeg comes late (#77). Replanned on 2026-12-07: a video is live as soon as it's uploaded, and gets a transcoded MP4 in the background, kept next to the original, unless it's an MP4 every browser already plays (Transcoding).
- The production user-content host is served directly (DNS only, no CDN proxy). Staging is behind Cloudflare Zero Trust, so a single request there is capped at 100 MB.

## Steps

Order and dependencies. Steps on the same line can run in parallel once their dependency is merged.

| Issue | Step                                                                      | Depends on |
| ----- | ------------------------------------------------------------------------- | ---------- |
| #67   | Store uploaded files and serve them from the user-content host (images)   | this spec  |
| #68   | Upload files from the dashboard and view them on `/view/:key`             | #67        |
| #69   | Strip location and camera metadata from uploaded images                   | #67        |
| #70   | Accept PDF and text files, previewed from the user-content host           | #68        |
| #71   | Render Markdown files on the user-content host                            | #70        |
| #72   | Upload large files in chunks, with resume                                 | #68        |
| #73   | Accept videos (MP4, WebM) with the browser's player, and HTTP Range       | #72        |
| #74   | Accept audio files with the browser's player                              | #73        |
| #75   | Accept archives as download-only files                                    | #72        |
| #76   | Let creators password-protect files (signed content URLs)                 | #73        |
| #77   | Transcode every video in the background with ffmpeg, keeping the original | #73        |
| #78   | Open file uploads to every signed-in user                                 | #67–#76    |
| #96   | Privacy check: show and choose to strip image, video and audio metadata   | #69, #77   |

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
| video   | MP4, WebM, up to 500 MB                 | its own type, inline, Range              | #73  |
| audio   | MP3, M4A, Ogg (Vorbis, Opus), WAV, FLAC | its own type, inline, Range              | #74  |
| archive | zip, tar, gzip/tgz, bzip2, xz, 7z       | its own type, always `attachment`        | #75  |
| video   | MOV, MKV, AVI, 3GP, up to 500 MB        | its own type, inline, Range              | #77  |
| video   | every video → transcoded H.264 MP4      | `video/mp4` at `?transcoded`, inline     | #77  |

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
- Column added by #96 (Metadata): `keep_metadata`, true when the uploader kept the file's metadata in the Privacy check; null or false means it was stripped at finish. Not payload.
- Columns added by #77, for videos (Transcoding): `transcode_status` (`queued`, `running`, `done`, `failed`; null for anything but a video with a picture), `original_playable`, `original_codecs`, `needs_transcode`, `transcoded_size` (kept on purge, like `file_size`), `transcoded_at` and `poster_at`. A tombstone clears all but `transcoded_size`.

## Upload protocol

Two steps, so the metadata (expiry, custom key, quota, disk space) is checked before any bytes are sent. Every refusal below answers JSON with an English `message` and `data: { code, params? }` (#106, [i18n.md](i18n.md#error-codes)); its code is named in brackets.

1. `POST /api/files` (app host, JSON, signed in, admin until #78): `{ name, size, expiry, expiresAt?, customKey?, password?, keepMetadata? }`.
   - `keepMetadata` (#96, Metadata) is stored as `keep_metadata` on the pending item, since the strip runs at finish, in a later request. Omitted or false: the metadata is stripped.
   - A password (#76) is hashed with `hashPassword()` before the disk-space and quota checks, so nothing awaits between the quota check and the insert. Only the hash is stored.
   - It runs the same checks as links and pastes: `resolveExpiry()`, `assertCustomKeyAllowed()`, `enforceCreateQuota()`, `insertItem()` (409 on a taken key).
   - It also checks that `size` fits under the largest class cap and that the disk keeps its reserve (Lifecycle and disk; 507 [`storage_full`]): twice `size` unless `keepMetadata`, since a video or audio strip writes a second copy before replacing the first.
   - It inserts a pending item (`kind = 'file'`, `uploaded_at` null), which reserves the key, and returns `{ key, chunkSize }`.
2. The bytes, in chunks (#72): our own small protocol, modeled on the core of tus, with no dependency. `chunkSize` is `runtimeConfig.uploadChunkBytes` (env `NUXT_UPLOAD_CHUNK_BYTES`, 10 MiB), sent by `POST /api/files` so the client never hardcodes it. Every size takes the same path: a small file is one chunk. Anything but the creator's own pending file (not disabled, not expired) answers 404, so keys can't be probed.
   - `PATCH /api/files/:key/content`, headers `Upload-Offset: <n>` and `Content-Length`, raw body = the next bytes. The body is streamed and appended to `.partial/<key>`, counted, and never buffered in memory.
     - Checked before the body is read (`checkChunk()`, `server/utils/upload-chunks.ts`), in this order: no `Content-Length` 411 [`content_length_required`], a malformed `Content-Length` or `Upload-Offset` 400 [`content_length_invalid`, `upload_offset_required`], a body over `chunkSize` 413 [`chunk_too_large`], an `Upload-Offset` other than the current offset 409 [`chunk_offset_mismatch`] (the real offset in the response's `Upload-Offset` header), `offset + length` past the declared size 400 [`chunk_past_declared_size`]. A refused chunk changes nothing. A body longer or shorter than its `Content-Length` answers 413 [`chunk_over_length`] or 400 [`chunk_length_mismatch`].
     - **The offset is the partial file's size on disk**, so there's no column. A chunk cut off mid-request leaves only the bytes that arrived, in order, and the item stays pending. The client asks `HEAD` and continues from there.
     - One request per key at a time: a second `PATCH` while one is in flight answers 409 [`upload_in_progress`] without an `Upload-Offset` (an in-memory set of keys, released once the partial file is closed) and changes nothing.
     - An intermediate chunk answers 204 with the new `Upload-Offset`.
     - The chunk that completes the file (an empty one too, if the bytes all arrived before a failure) finishes it: the type is detected and checked against the class cap. A video is probed. Unless the uploader kept it, the metadata of an image, a video or an audio file is stripped (Metadata), and `file_size` becomes the stripped size. A video or audio strip is an ffmpeg remux, so the last chunk's response waits for it: seconds for a large video. The file is renamed to `<key>`, and `mime_type`, `file_size` and `uploaded_at` are set, in the same tick (so the orphan sweep never sees a finished file whose item isn't live yet). It answers 200 with `{ key, shortUrl, viewUrl, contentUrl, name, size, mimeType, expiresAt, protected, transcoding }` (`transcoding`: a video whose job was queued, #77). The form shows no direct URL for a protected file, since it answers 403 without a signature.
     - A failure while finishing deletes the partial file and tombstones the item: 415 for a wrong type [`file_unsupported`], a zip named as an app or a script [`file_executable_zip`, `params: { extensions }`], an image the stripper can't read [`file_unreadable_image`], a video ffprobe can't read or ffmpeg can't remux [`file_unreadable_video`], an audio file ffmpeg can't remux [`file_unreadable_audio`]; 413 too large for its type [`file_too_large`, `params: { maxBytes }`, the detected class's cap, which the form shows]; 410 tombstoned meanwhile [`upload_expired`]. The key stays used, as every key does.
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
- MOV, 3GP, Matroska and AVI (#77), stored under their own types:

  | Format   | Detection                              | Served as, downloaded as   |
  | -------- | -------------------------------------- | -------------------------- |
  | MOV      | an `ftyp` box with major brand `qt  `  | `video/quicktime`, `.mov`  |
  | 3GP, 3G2 | an `ftyp` box with a major brand `3g…` | `video/3gpp`, `.3gp`       |
  | Matroska | the EBML header's DocType `matroska`   | `video/x-matroska`, `.mkv` |
  | AVI      | `RIFF`, 4 bytes, `AVI `                | `video/x-msvideo`, `.avi`  |

- **Probed at finish** (#77): the magic bytes don't say which codec a video holds, so every video is read with ffprobe when its last chunk arrives. A file ffprobe can't read, or with neither a picture nor a sound, gets a 415, "This video couldn't be read." (`file_unreadable_video`), and is tombstoned. The probe also decides whether every browser plays the original as it is (Transcoding).
- Audio (#74), class `audio`, cap 100 MB. Every format plays in the browser's own `<audio>`, so nothing is transcoded. Tags (ID3 artist, album, cover art) are shown in the Privacy check and stripped unless the uploader keeps them (#96, Metadata).

  | Format | Detection                                                                                                                                                                                                                                                   | Served as, downloaded as |
  | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
  | MP3    | an ID3v2 tag (`ID3`, major version 2 to 4, revision not `FF`, the 4 size bytes below `80`), or an MPEG audio frame header at offset 0: sync `FF Ex`/`FF Fx`, version not the reserved `01`, layer III, bitrate index not `1111`, sample-rate index not `11` | `audio/mpeg`, `.mp3`     |
  | M4A    | an `ftyp` box with major brand `M4A `                                                                                                                                                                                                                       | `audio/mp4`, `.m4a`      |
  | Ogg    | `OggS`, version 0, and the first packet (after the page's segment table) starts with `01 vorbis` or `OpusHead`. Ogg Theora (video), Ogg FLAC and Speex get the 415 that lists the formats                                                                   | `audio/ogg`, `.ogg`      |
  | WAV    | `RIFF`, 4 bytes, `WAVE`                                                                                                                                                                                                                                     | `audio/wav`, `.wav`      |
  | FLAC   | `fLaC`                                                                                                                                                                                                                                                      | `audio/flac`, `.flac`    |

  An audio-only MP4 whose major brand is a video one (`isom`, `mp42`: what some Android recorders write) stays `video/mp4` and plays in `<video>`. Not accepted: AAC in ADTS (`.aac`, its frame header has layer `00`), Opus in WebM (a WebM is a video), MIDI, AIFF.

- Archives (#75), class `archive`, cap 500 MB. Download only: never extracted, listed or previewed, always served as `attachment`, so zip bombs don't apply. The signature table checks tar first: a tar starts with its first entry's name, which may look like another signature (`GIF89a.txt`).

  | Format | Detection                                                                                                                                                              | Served as, downloaded as                                    |
  | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
  | zip    | `50 4B 03 04` (a local file header) or `50 4B 05 06` (an empty zip)                                                                                                    | `application/zip`, its own extension (below)                |
  | gzip   | `1F 8B 08` (deflate, the only method gzip defines)                                                                                                                     | `application/gzip`, `.gz`, or `.tgz` / `.tar.gz` kept       |
  | bzip2  | `BZh`, a block size `1`–`9`, then the block magic `31 41 59 26 53 59` or the end-of-stream magic `17 72 45 38 50 90`. `BZh` alone is printable: a text file stays text | `application/x-bzip2`, `.bz2`, or `.tbz2` / `.tar.bz2` kept |
  | xz     | `FD 37 7A 58 5A 00`                                                                                                                                                    | `application/x-xz`, `.xz`, or `.txz` / `.tar.xz` kept       |
  | 7z     | `37 7A BC AF 27 1C`                                                                                                                                                    | `application/x-7z-compressed`, `.7z`                        |
  | tar    | `ustar\0` (POSIX) or `ustar  \0` (GNU) at offset 257, so at least 263 bytes are read                                                                                   | `application/x-tar`, `.tar`                                 |

  Zip-based formats (docx, xlsx, odt, epub, kmz, apk, jar, …) are zips by their bytes, and the bytes can't tell a document from an app. A zip keeps its own extension (`report.docx`) or gets `.zip` without one, except when its last extension (case ignored) is on `EXECUTABLE_ZIP_EXTENSIONS` (`shared/utils/files.ts`: apps and packages such as `apk`, `jar`, `ipa`, `msix`, `crx`; web pages and HTML applications such as `html`, `svg`, `hta`, `mht`; executables, scripts and shortcuts such as `exe`, `bat`, `ps1`, `js`, `sh`, `lnk`, `url`). Those get a 415 that lists every refused extension (`file_executable_zip`, the extensions in `params.extensions`), so a file is never served under a name the OS installs or runs. `page.html.zip` is accepted, `archive.zip.html` isn't. Renaming before upload gets around it; reading the zip's own file names is #78.

- Download name: the sanitized original name (no path separators or control characters, at most 255 bytes) with the canonical extension of the detected type. `photo.png` that is really a JPEG is downloaded as `photo.jpg`. An extension already before the replaced one isn't doubled: `site.7z.zip` that is a 7z is downloaded as `site.7z`.
- `Content-Disposition` carries the name as an ASCII fallback plus `filename*=UTF-8''…` (RFC 5987). Names never appear in URLs or logs.

## Metadata

#69 stripped every image's metadata. #96 shows it first and lets the uploader choose, for images, videos and audio (decisions.md, 2026-12-07).

### The Privacy check

Once an image, a video or an audio file is picked, the File tab shows a **Privacy check** box (`app/components/MetadataPrivacyCheck.vue`):

- **Metadata found**: the box lists it (location, place, date, camera, lens, serial number, owner, title, artist, album, description, comment, copyright, software, cover art, and "Also: XMP, IPTC, Other tags…" for blocks with nothing else to show). The checkbox "Remove this data before sharing" is **unchecked**: the file is kept as uploaded unless the uploader ticks it.
- **None found** (nothing detected, a format the page doesn't read, or a read error): "No metadata found, but some may be present that this page can't read." The checkbox "Remove any metadata before sharing" is **checked**: metadata the uploader never saw is stripped unless they untick it.
- **AVIF**: "AVIF images are uploaded as they are: their metadata can't be removed." No checkbox.
- PDF, text and archives get no box.

Whether a file gets a box comes from its bytes (`sniffMediaFormat()`), never from the browser's type, which is often empty for MKV, FLAC or Opus: a file that slipped past the box would otherwise be kept unseen. The form sends `keepMetadata: !remove` (true for files with no box). The Upload button waits while the file is read. Values are shown as escaped text only. GPS is plain coordinates, never a map link.

**The reader** (`shared/media-metadata/`, pure, no dependency, unit-tested) runs in the browser on the picked `File` through `Blob.slice`, reading only what each format needs, at most 32 MB in all (`MAX_READ_BYTES`). It sniffs the format from magic bytes, never from the browser's type. Detection proper stays on the server.

| Format               | What it reads                                                                                                                                                                                        |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| JPEG, PNG, WebP, GIF | the whole file (at most 20 MB): the blocks the stripper drops. Exif (IFD0, Exif and GPS IFDs: position, camera, dates, lens, serial numbers, owner, software…), XMP, IPTC, comments, PNG text        |
| MP4, MOV, 3GP, M4A   | the top-level box headers, then `moov` whole (at most 16 MB): `udta` (`©xyz`, `©mak`, `©mod`…, 3GPP `loci` and strings), `meta` (iTunes `ilst`, Apple `mdta` keys), cover art, timed-metadata tracks |
| MP3                  | the ID3v2 tag at the start (at most 16 MB), ID3v1 in the last 128 bytes, an APEv2 footer                                                                                                             |
| FLAC, Ogg            | the leading metadata blocks or pages: Vorbis comments (`VORBIS_COMMENT`, Vorbis `\x03vorbis`, Opus `OpusTags`) and pictures. The vendor string isn't shown: every file must name its encoder         |
| WAV                  | the chunk headers, then `LIST`/`INFO`, `bext` and `id3 `; `iXML` and XMP are listed                                                                                                                  |
| WebM, MKV, AVI, AVIF | nothing: "none found" (AVIF: its own note)                                                                                                                                                           |

An Exif holding only the Orientation counts as nothing: the stripper keeps it anyway.

### Stripping

At finish, unless `keep_metadata`, before the file goes live:

- **JPEG, PNG, WebP, GIF**: `stripImageMetadata()` (below).
- **Video and audio**: one ffmpeg remux into the same container (`stripArgs()`, `server/utils/video.ts`): `-c copy`, so nothing is re-encoded, with `-map_metadata -1 -map_chapters -1 -fflags +bitexact`. A video keeps its pictures (`0:V`, never cover art), sound and subtitles, and drops data tracks (an iPhone's location samples) and attachments; audio keeps only its sound (`0:a`), so cover art goes. An MP4 gets `-movflags +faststart`, an MP3 neither ID3 tag. It writes `.partial/<key>.stripped`, checks its magic bytes still detect as the same type, and renames it over the partial file. It runs through `runProcess()` like the transcoding jobs (no shell, `nice`, `-protocol_whitelist file`, the input format forced, the 5-minute stall watchdog, 30 minutes at most). A file ffmpeg can't read gets 415 ("This video couldn't be read." or "This audio file couldn't be read.", `file_unreadable_video` or `file_unreadable_audio`) and is tombstoned. The orphan sweep keeps a `.stripped` file while its item is pending; a restart deletes it.
- A video is probed before it's stripped, so an unreadable one gets the video 415 either way; `needs_transcode` is decided on the stripped file.
- A kept file is stored byte for byte as uploaded. A kept image isn't walked, so one the stripper couldn't read is accepted (its magic bytes still decide its type).

### Images

#69. `server/utils/image-metadata.ts`, pure (unit-tested, no Nitro imports). `stripImageMetadata()` drops an image's metadata blocks and copies every other byte as is: no re-encoding, so no quality loss and no dependency. It runs in memory (images are at most 20 MB) and the result replaces the partial file before the rename.

| Format | Dropped                                                                                                    | Kept                                                                                         |
| ------ | ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| JPEG   | APP1 (Exif, XMP), APP3–APP13 (APP13: Photoshop/IPTC), APP15, COM, APP2 that isn't `ICC_PROFILE` (e.g. MPF) | APP0 (JFIF), APP2 `ICC_PROFILE`, APP14 (Adobe), every non-APP marker, everything from SOS on |
| PNG    | `eXIf`, `tEXt`, `zTXt`, `iTXt`, `tIME`                                                                     | every other chunk (`iCCP`, `sRGB`, `gAMA`, `pHYs`, APNG's `acTL`/`fcTL`/`fdAT`…)             |
| WebP   | `EXIF`, `XMP ` (their `VP8X` flags are cleared, the RIFF size rewritten)                                   | every other chunk (`ICCP`, `ANIM`, `ANMF`…)                                                  |
| GIF    | comment extensions, the `XMP DataXMP` application extension                                                | every other block (the `NETSCAPE2.0`/`ANIMEXTS1.0` loop extension…)                          |

- **Orientation:** if a JPEG's Exif has an Orientation other than 1, a minimal APP1 Exif segment holding only that tag is written back after APP0, so phone photos don't show rotated. It's read with the Privacy check's Exif reader (`exifOrientation()`, `shared/media-metadata/exif.ts`).
- **A malformed file is refused:** if the structure can't be walked (a truncated JPEG, a bad PNG chunk length), the upload fails with 415 "This image couldn't be read." (`file_unreadable_image`) and the item is tombstoned. A broken Exif inside an APP1 doesn't refuse the image: the segment is dropped anyway, without its Orientation. A GIF that ends between blocks without its trailer is accepted (encoders often leave it out).
- **AVIF passes through unchanged.** Removing its Exif item would mean rewriting the `iloc` offsets, which isn't worth it for a format cameras rarely produce.
- Bytes after a JPEG's or PNG's end (after the first scan, after `IEND`) and a GIF's trailer are copied as they are. Bytes past a WebP's RIFF size are left out.

## User-content host

`GET` and `HEAD /<key>` on the content host (`handleContentKey()`, called from the host middleware's content branch). `/robots.txt` and `/health.json` stay as they are, and every other path stays a plain-text 404. Pastes are served there too (#102, Pastes, below).

- Unknown key, or a link: plain-text 404. Not live: plain-text 410, also when the bytes are missing on disk. The content host never renders the app or the short host's branded page.
- The download name is in `Content-Disposition` as an ASCII fallback (accents dropped, anything else non-ASCII, `"` and `\` become `_`) plus `filename*=UTF-8''…`.
- Headers on every file:

| Header                         | Value                                                                                                            |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| `Content-Type`                 | the detected type (`text/plain; charset=utf-8` for the text class)                                               |
| `X-Content-Type-Options`       | `nosniff`                                                                                                        |
| `Content-Security-Policy`      | `sandbox; default-src 'none'; frame-ancestors 'none'`; video and audio drop `sandbox` and add `media-src 'self'` |
| `Content-Disposition`          | `inline` for image, pdf, text, video, audio; `attachment` for archives and `?download`                           |
| `Cache-Control`                | `private, max-age=300` (never in a shared cache); `no-store` for protected files                                 |
| `X-Robots-Tag`                 | `noindex, nofollow`                                                                                              |
| `Referrer-Policy`              | `no-referrer`                                                                                                    |
| `Cross-Origin-Resource-Policy` | `cross-origin` (the app host, another site, embeds the files)                                                    |
| `Content-Length`               | the file size; the range's length for a 206                                                                      |
| `Accept-Ranges`                | `bytes` (#73)                                                                                                    |
| `Last-Modified`                | `uploaded_at`, as an HTTP date (#73)                                                                             |

- `frame-ancestors 'none'`: no site frames a file, the app included.
- Video and audio add `media-src 'self'` (decisions.md 2026-12-07). Opened directly, the file becomes a media document that inherits the header, and its player fetches the same URL again (Range requests to seek, or to reach an MP4's `moov` box at the end). With only `default-src 'none'`, the browser blocks those fetches and the file doesn't play. `'self'` is the user-content host. They also drop `sandbox` (decisions.md 2026-12-07): Safari builds the media document's player with a script of its own, which `sandbox` blocks. The browser makes that document itself (`nosniff`, a `video/*` or `audio/*` type), `default-src 'none'` still blocks every page script, and `frame-ancestors 'none'` stays. The rule follows the class, `?download` included.
- PDFs keep `sandbox`: the owner's check (#70, decisions.md 2026-12-06) found that every tested browser renders a PDF top-level with this header, while framed PDFs were blocked or only partly shown. So PDFs are opened, never framed, and need no exception.
- Markdown (#71): a text file named `.md` or `.markdown`, at most 1 MB (`MARKDOWN_RENDER_MAX_BYTES`, `rendersAsMarkdown()` in `shared/utils/files.ts`), is sent as a page rendered on the server (Rendered Markdown, below). `?raw` sends its source as `text/plain; charset=utf-8`, inline, and `?download` the `.md` as an attachment, both with the headers above. A larger Markdown file is served as plain text, so a request's time stays bounded.
- Range requests (#73), below: browsers seek in a video with them, and Safari won't play video or audio without them.
- Pastes (#102, `servePaste()`): from the DB, at most 100 KB. A plain paste is `text/plain; charset=utf-8`, inline, with the default CSP. A paste marked as Markdown (`items.markdown`) is the rendered page (Rendered Markdown, below, titled `<key>.md`); its `?raw` sends the source as `text/plain; charset=utf-8`, inline. `?download` makes either an attachment named `<key>.txt` or `<key>.md`. Same shared headers as a file. A paste isn't a file's bytes: it ignores `Range` (200) and sends neither `Accept-Ranges` nor `Last-Modified`. A protected paste needs a signed URL, like a protected file (Password-protected files).
- A video's derived files (#77): `?transcoded` serves the transcoded MP4 (`video/mp4`, media CSP, downloaded as `<name>.mp4`), `?poster` the poster (`image/jpeg`, the default CSP, `<name>.jpg`). Both answer Range requests, take `?download`, and send their own write time as `Last-Modified`. Before the job wrote them they answer a plain-text 404; on anything but a video the flags are ignored.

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

`/view/:key` (public, noindex) shows the file's name, size, expiry, "Copy link" with a menu of the file's direct links (unprotected only, #102; a protected file gets a plain "Copy link"), "Download" (`<content-url>?download`, or `&download` after a signed URL) and "Report", or "Delete" for the file's owner (#100). A video's Copy and Download are menus instead (Transcoding). A protected file shows only the unlock form until it's unlocked, with no Report (#110: nothing to report before the content is shown; Password-protected files). The content itself comes from the content host only:

| Class   | On the view page                                                                                                                                                                                                      |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| image   | `<img>` from the content URL                                                                                                                                                                                          |
| pdf     | a file card, plus Open (the content URL in a new tab, `rel="noopener noreferrer"`) and Download                                                                                                                       |
| text    | its first 100 KB as escaped text in a `<pre>` (#102), plus Raw, Copy text (#110, when the preview isn't truncated) and Download; rendered Markdown gets Preview (the content URL) and Raw (`?raw`), both in a new tab |
| video   | `<video controls preload="metadata" playsinline>`, the browser's own player (below, and Transcoding)                                                                                                                  |
| audio   | `<audio controls preload="metadata">`, the browser's own player (below)                                                                                                                                               |
| archive | a file card (archive icon, name, size, format such as "ZIP archive"), Download as the main button                                                                                                                     |

Video (#73): the browser's own player, no library (Plyr and Vidstack only pay off with adaptive streaming, which is out of scope) and no autoplay. Full width, at most the viewport's height. Inside the element, a Download link is the fallback for a browser without `<video>`. What it plays, and the placeholder when it can't play yet, are in Transcoding.

Audio (#74): the browser's own player, full width, no library and no autoplay, with a Download link inside the element as the fallback. Every accepted format plays in current Chrome, Firefox and Safari: Safari plays Ogg Vorbis and Ogg Opus since 18.4 (macOS Sequoia 15.4, iOS 18.4), so the page has no Safari note (decisions.md, 2026-12-06).

The app never frames user content (`frame-ancestors 'none'`): framed PDFs were blocked or only partly shown in the tested browsers, mobile included, and text follows the same rule, rendered Markdown included (decisions.md, 2026-12-06, #71). Open, Preview and Raw show the file on the content host in a new tab.

Text preview (#102): `GET /api/items/:key` (and the unlock, for a protected file) returns `textPreview: { text, truncated }` for a text file, its first `TEXT_PREVIEW_MAX_BYTES` (100 KB, the paste cap) read from disk (`readTextPreview()`, `server/utils/text-preview.ts`), cut between characters, a leading BOM dropped. The page shows it like a paste: escaped in a `<pre>`, never rendered, Markdown included. A cut file adds "Showing the first 100 kB." (`view.textPreview.truncated`, the size in the page's language) with a link to Raw. "Copy text" (#110) copies the `<pre>` text when the preview holds the whole file (`truncated` false); a cut file has none, since half a file would pass for the whole, and the app host can't read the rest from the content host. Missing bytes on disk: no `textPreview`, and the file card shows.

The Copy menu (#102, `CopyLinkButton`): "Copy link" copies the short URL; its menu holds "Direct link" (an image, PDF, plain text, audio or archive), "Direct link: preview" and "Direct link: raw" (rendered Markdown), or a video's versions (Transcoding).

OG meta stays generic ("File · Ephemeral", "A file shared with Ephemeral."): never the name, the image or the key.

`GET /api/items/:key` returns file metadata (`name`, `size`, `mimeType`, `contentUrl`, a video's `video`, Transcoding, and a text file's `textPreview`) for an unprotected file. For a protected one it returns only `{ key, kind: 'file', protected: true, createdAt, expiresAt }`. `GET /api/items` lists files with their name, size and type.

## Password-protected files

#76. Creators can set a password on a file, like on links and pastes (#59), with the same rules (`shared/utils/password.ts`, `shared/schemas/password.ts`). The unlock endpoint can't hand out content directly: the bytes come from another host.

- Cookies wouldn't work here: the content host is cross-site from the app, and browsers block third-party cookies.
- **Before unlocking**, `GET /api/items/:key` returns metadata only: `{ key, kind: 'file', protected: true, createdAt, expiresAt, owned: false }`. No name, size or type: a file name can be as revealing as the content ("salary-2026.pdf"). The view page server-renders the unlock form ("This file is password protected"), with no content URL and no name.
- **Unlocking**: `POST /api/items/:key/unlock` (same rate limits, same 404/410/403 rules as #59) returns `{ kind: 'file', name, size, mimeType, contentUrl, contentUrlExpiresAt }`, where `contentUrl` is a **signed content URL**: `<content-host>/<key>?exp=<unix seconds>&sig=<base64url HMAC-SHA256(k, "<key>.<exp>")>`.
- **The signing key `k`** is HKDF-SHA256 of the app secret (`runtimeConfig.appSecret`, `NUXT_APP_SECRET`, the secret the session is sealed with), info `ephemeral:content-url:v1`, 32 bytes, derived once per process. There's no new secret. Rotating the app secret also invalidates live signed URLs, which is fine for URLs this short-lived. `server/utils/content-signing.ts` is pure (unit-tested, no Nitro imports): `deriveContentKey()`, `signContentUrl()`, `verifyContentSignature()`.
- **Lifetime: 4 hours** (`CONTENT_URL_TTL_SECONDS`, in `shared/utils/item-urls.ts` so the File tab’s note can say it, #112), so a long video plays to the end with Range requests. `exp = min(now + 4 h, expiresAt)`, in whole seconds rounded down: never past the item's expiry. The signature covers the key and `exp` only, so `&download`, `&raw`, and a video's `&transcoded` and `&poster` (#77) can be appended.
- **On the content host**, a protected file needs a valid signature, `?download` and `?raw` included. A missing, malformed, invalid or expired one answers **403**, plain text: "This link has expired or is invalid. Open the item's page again." `exp` must be digits only and `sig` 43 base64url characters; the signatures are compared with `timingSafeEqual` once their lengths match. The check comes after 404 (unknown) and 410 (not live). Served files get `Cache-Control: private, no-store` instead of `max-age=300`; `Referrer-Policy: no-referrer` (already set) keeps the signed URL out of `Referer` when a PDF links elsewhere. Unprotected files ignore `exp` and `sig`.
- **After unlocking**, the view page shows the same preview as an unprotected file (image, Open for PDFs, the text with Preview and Raw, video, audio, archive card), from the signed URL, and no direct link in the Copy menu. Nothing about an unlock is remembered: every visit asks again.
- **The owner** (#100) is never asked: for the signed-in creator, `GET /api/items/:key` adds `owned: true` and `unlocked`, the unlock's payload with a fresh signed URL. The page shows the file at once, server-rendered.
- **The trade-off**: a signed URL is a bearer token until it expires. The File tab says so under the password field: "Anyone with the file's unlocked address can open it for up to 4 hours." Revoking one early, per-visitor tokens and encryption at rest are out of scope.
- Purge and delete wipe `password_hash` with the rest of the payload, as for links and pastes.
- **Protected pastes** (#102) use the same signed URLs: the unlock, and the owner's `GET /api/items/:key`, return `{ kind: 'paste', content, markdown, contentUrl, contentUrlExpiresAt }`, so Preview, Raw and Download work. The page offers no direct link to copy.

## Transcoding

#77, replanned 2026-12-07 (decisions.md). **Sharing comes first**: a video is live as soon as its upload finishes, like any file. Then ffmpeg makes a **poster** in the background and, unless the original already plays everywhere as it is, a **transcoded MP4**, both kept next to the original until the item is purged. The original stays as uploaded, unless the uploader had its metadata stripped (#96, Metadata): then it's the remuxed file, the same packets without the metadata.

**ffmpeg** comes from Debian's packages, in the image's runtime stage, the devcontainer and CI. It's the only system dependency in this plan. `server/utils/video.ts` is pure (unit-tested, no Nitro imports): probing, the plan, the arguments, and `runProcess()`.

- Spawned with an argument array, **never a shell**, as `nice -n 10 ffmpeg …`, with `-nostdin -hide_banner -loglevel error -protocol_whitelist file -threads 2` and the input format forced from the detected type (`-f mov` for MP4, MOV and 3GP; `-f matroska` for WebM and Matroska; `-f avi`).
- **No length limit**, only the 500 MB cap. Instead of a fixed timeout, ffmpeg runs with `-progress pipe:1` and gets `SIGKILL` when its `out_time_us` doesn't advance for 5 minutes, or past `max(30 min, 4 × duration)`. ffprobe gets 30 s, the poster 2 minutes.
- stderr is kept only for one log line on failure, with the uploads path and the key cut out. Logs never hold a key or a file name.
- **One log line per job** (`jobDoneLine()`, `jobFailedLine()`): what it did (encode, remux, poster only), the picture's codec and size in and out, the video's duration against the time taken (× realtime), the sizes before and after, and the jobs still queued. For example: `[video] done: encode hevc 1920x1080 → h264 1920x1080, 1 min 51 s of video in 37 s (3.0× realtime), 187 MB → 58 MB (31%), queue 2`.

**At finish**, ffprobe reads the video (Type detection). `isBrowserPlayable()` sets `original_playable`: true for an MP4 with 8-bit 4:2:0 H.264 and AAC or MP3 (or no audio), or a WebM with VP8, VP9 or AV1 and Opus or Vorbis (or no audio). HEVC, MOV, MKV, AVI and 3GP are false. `originalCodecs()` stores an MP4 or WebM original's RFC 6381 codecs in `original_codecs` (`hvc1.1.6.L120.B0,mp4a.40.2`, `avc1.640028,mp4a.40.2`, `vp9,opus`; null for other containers or a codec it can't name), so the view page can ask the visitor's browser. `needsTranscodedCopy()` sets `needs_transcode`: false for an MP4 that every browser plays, within 1080p, with its index (`moov`) before its media (`mp4IndexFirst()` reads the top-level boxes). A copy of such a file would hold the same packets in a new container: a duplicate on disk (decisions.md). A WebM gets a copy: AV1 and VP9 don't play on older Apple devices. A video with a picture gets `transcode_status = 'queued'` either way, for its poster, and the worker is woken. One without a picture (an audio-only MP4 with a video brand) gets no job and plays as in #73.

**The transcoded version** (`planTranscode()`), when `needs_transcode`, is always an MP4 with H.264 (`yuv420p`) and AAC, `-movflags +faststart` and `-map_metadata -1 -map_chapters -1` (no GPS, device or capture data). It keeps the picture (never cover art) and the first audio stream.

- **Remux** (`-c:v copy`): the picture is already 8-bit 4:2:0 H.264 within 1920×1080 in its own orientation, and it isn't an AVI. The audio is copied if it's AAC, else encoded.
- **Encode**: everything else, `-c:v libx264 -preset veryfast -crf 23 -pix_fmt yuv420p`, scaled down to fit 1920×1080 (or 1080×1920 for a portrait video), never up, to even dimensions. ffmpeg turns the picture upright first. Audio: `-c:a aac -b:a 128k`, or copied when already AAC.
- **Poster**: one JPEG frame at 1 s (0 for a shorter clip), fitted to 1280 px.

**Files**: `<uploadsDir>/<key>.transcoded.mp4` and `<uploadsDir>/<key>.poster.jpg`, written in `.partial/` and renamed. Keys can't contain `.`, so they never collide with a key. Purge, owner delete and cancel delete them with the original (`removeUpload()`, which also kills a running job). The orphan sweep deletes a derived file whose item isn't live, and a partial one unless its item's job is `running`.

**Jobs** (`server/utils/video-worker.ts`, queue functions in `server/utils/items.ts`): one in-process worker, **one job at a time**, oldest upload first (`takeNextVideoJob()`, live videos only: disabled and expired ones wait for their purge).

1. Before a job, the free-space reserve is checked with the original's size as an estimate. If space is short, the job goes back to the queue and the hourly task wakes the worker again.
2. The poster is written and `poster_at` set. A failed poster doesn't fail the job.
3. Without `needs_transcode`, the job ends here: `done`, with no transcoded size or time. Otherwise the transcoded MP4 is written, then renamed into place in the same tick as `transcode_status = 'done'`, `transcoded_size` and `transcoded_at` are set. Every update checks the job is still `running` and the item not tombstoned; otherwise the files are deleted.
4. **A failure** sets `failed` and deletes the partial files. **The item stays live**: the original is still served.

At startup, `running` jobs go back to `queued` and their partial files are deleted (`server/plugins/video-worker.ts`). The worker is woken at startup, when an upload queues a job, and by the hourly task.

**API**: `GET /api/items/:key` (unprotected) and the unlock's file answer carry, for a video, `video: { status, originalPlayable, originalCodecs, transcodes, transcoded: { size, contentUrl } | null, posterUrl }` (`transcodes`: a copy is made; rows from before `needs_transcode` count as making one). The URLs are `?transcoded` and `?poster` on the content URL, the signed one for a protected file. A protected item before unlocking gets nothing, as before. `GET /api/items` adds `transcodeStatus` (null for a video that gets no copy: its poster is nothing to wait for); the dashboard shows "Transcoding…" while it's `queued` or `running`. The finishing `PATCH` returns `transcoding` (a copy is being made). The File tab then opens the video's page (#100), which shows the transcoding itself.

**View page**, videos only:

- **Player**: the transcoded MP4 once it's ready, with its poster; until then the original if `originalPlayable` or no copy is made, or once the page is mounted, if this browser answers `"probably"` to `canPlayType('<type>; codecs="<originalCodecs>"')` (an HEVC MP4 in Safari, or in Chrome with a hardware decoder). If the original then fails to play (`error` on the player), the page falls back to the placeholder. The server-rendered page can't ask the browser, so it shows the placeholder until then. Otherwise a placeholder the player's size, with the poster behind it once written: "This video is being transcoded for your browser. It will play here when it's ready. You can already download the original." (a link to `?download`). After a failure, a playable original still plays; otherwise the placeholder says "This video couldn't be transcoded. Download the original."
- **Live update**: while an unprotected video's copy is being made (`queued` or `running`), the page polls `GET /api/items/:key` every 10 s, only while the tab is visible. A player that started playing the original is never switched: only the menus change. A protected video shows its status as of the unlock, since polling would need the password again; its placeholder adds "Unlock again in a few minutes to watch it."
- **Copy**: a `UFieldGroup` of "Copy link" (the short URL, which opens this page) and a menu (`aria-label="More copy options"`) with "Direct link: original" and "Direct link: transcoded". When no copy is made, the menu holds only "Direct link" (#100: no "original" without another version). Each item shows its format and size ("MOV · 412 MB", "MP4 (H.264) · 85 MB"); the transcoded one is disabled with "Transcoding…" or "Transcoding failed" until it's ready. A protected video keeps a plain "Copy link" button: a signed URL is a bearer token.
- **Download** (#100): a `UFieldGroup` like Copy's. The "Download" button downloads the original (`?download`), and its menu (`aria-label="More download options"`) has "Original" and "Transcoded", described and disabled the same way, linking `?download` and `?transcoded&download` (after a signed URL for a protected video). When no copy is made, a plain "Download" button, as for any other file.

## Limits

Sizes, one constant table in `shared/utils/files.ts`, checked on create (declared size) and again once the bytes are in (real size):

| Class   | Cap    |
| ------- | ------ |
| image   | 20 MB  |
| pdf     | 200 MB |
| text    | 5 MB   |
| video   | 500 MB |
| audio   | 100 MB |
| archive | 500 MB |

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
- #77: the image grows by ffmpeg (a few hundred MB), transcoding uses CPU for minutes per video, and a video takes up to about twice its size on disk.
- #96: stripping a large video's metadata is a remux in the last chunk's request, which can take tens of seconds on a slow disk. The reverse proxy's read timeout on the app host must allow it; if it cuts the request off, the page retries and the empty last chunk finishes the upload again.

## Out of scope

- Paste raw view on the content host, an admin UI, malware scanning (weighed in #78), adaptive streaming (HLS/DASH), HEIC, thumbnails other than video posters, resuming an upload after reloading the page, object storage.
