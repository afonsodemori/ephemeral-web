# ephemeral

URL shortener plus expiring text pastes and file sharing. Small solo project: keep it simple, no new dependency without a reason.

## Stack

- Nuxt 4 (`app/` for the frontend, `server/` for Nitro), Nuxt UI v4 + Tailwind v4, TypeScript
- `@nuxtjs/i18n` (7 languages, no URL prefix, `docs/specs/i18n.md`)
- SQLite via Drizzle ORM (drizzle-kit migrations) + better-sqlite3 _(not installed yet)_
- Google OAuth via nuxt-auth-utils (scopes `openid profile`, no email; session sealed with `NUXT_APP_SECRET`)
- ffmpeg (Debian's package) in the image, the devcontainer and CI: it transcodes videos (#77). Spawned, never an npm package
- Deployed as a Node server (`.output/server/index.mjs`) in Docker (`linux/arm64` image on GHCR). Staging and production each run on their own Oracle Cloud VPS (ARM), behind that VPS's existing nginx. nginx must pass the original host (`proxy_set_header Host $host;`), otherwise host routing breaks.

## Commands

Run everything inside the devcontainer. `node_modules` is a Docker volume, so never run npm on the host.

- npm scripts in `package.json` are the source of truth: `npm run dev`, `npm run build`, `npm run preview`, `npm run lint`, `npm run format` / `format:check`, `npm run typecheck`, `npm run test` (`test:unit`, `test:integration`, `test:e2e`), `npm run db:generate`, `npm run icons` (rewrites the static icons in `public/`)
- CI runs `lint`, `format:check`, `typecheck`, `test` and `build`. Run them before pushing
- The Makefile only wraps them (`make dev`, ...). Don't put logic there that npm scripts can hold
- `postinstall` runs `nuxt prepare`: `.nuxt/` must exist for TypeScript and ESLint to work

## Branches & CI

- Flow: feature branch off `develop` → PR into `develop` → release PR `develop` → `main`. Hotfixes branch off `main` and are merged back into `develop`.
- Never commit directly to `main` or `develop`.
- Merge type: squash into `develop` (and hotfixes into `main`); merge commit between `develop` and `main` in either direction. See `docs/deployment.md`.
- Workflows: `ci.yml` (every push), `image.yml` (manual build, tag `<branch-slug>-<sha7>`), `deploy.yml` (manual; production only accepts `main-*` tags). Details and the VPS contract are in `docs/deployment.md`.
- Deploys are manual. Don't add auto-deploy or moving tags like `latest` without asking.

## Working on an issue

Work is tracked as GitHub issues, grouped by milestone ("MVP" shipped and is closed; current: "File uploads"). Each issue is one PR. When asked to implement an issue:

- Read the issue (`gh issue view <n>`) and the spec it points to (`docs/specs/mvp.md`, `docs/specs/files.md`, ...) first. If an issue listed under "Depends on" isn't merged into `develop` yet, stop and say so.
- Branch off an up-to-date `develop`: `feature/<n>-<slug>` (or `fix/`, `chore/`, `docs/`).
- Plan first when the issue spans several areas (DB, auth, a new dependency). Stay within the issue's scope: its "Out of scope" list is binding. Ask before adding a dependency the issue doesn't name.
- Owner input marked `TODO` in an issue (names, addresses, provider choices): ask, don't invent.
- Write the tests the issue lists. Run `lint`, `format:check`, `typecheck`, `build` and `test` before pushing.
- If the implementation departs from the issue or the spec, record why in `docs/decisions.md`, update the spec if it no longer holds, and leave a comment on the issue.
- Commit locally, then stop. Push and open the PR only when asked. The PR goes into `develop` with `Closes #<n>` in the body. Never merge it.

## Hosts

One app serves all three hosts. Nitro middleware routes by `Host` header. Never hardcode hosts: read them from `runtimeConfig.public` (`appUrl`, `shortUrl`, `contentUrl`; env `NUXT_PUBLIC_APP_URL`, `NUXT_PUBLIC_SHORT_URL`, `NUXT_PUBLIC_CONTENT_URL`).

| Role         | Dev                          | Staging                                | Production                     |
| ------------ | ---------------------------- | -------------------------------------- | ------------------------------ |
| App UI       | `localhost:3000`             | `ephemeral.staging.afonso.dev`         | `ephemeral.afonso.dev`         |
| Short links  | `fns.localhost:3000`         | `staging.fns.fyi`                      | `fns.fyi`                      |
| User content | `usercontent.localhost:3000` | `ephemeral.staging.fnsusercontent.fyi` | `ephemeral.fnsusercontent.fyi` |

## Domain rules

- One `items` table and one key namespace for `link`, `paste` and `file`. `<short-host>/:key` redirects to the target URL (link) or to the item's page on the app host (paste, file).
- Keys: generated keys are random base62, 7–8 chars. Never sequential. The app accepts any key matching `^[0-9A-Za-z_-]{1,32}$` (legacy custom keys, imported), checked only through `shared/utils/keys.ts`. Never reuse a key: rows are tombstoned, never deleted.
- Custom keys (#61): creators may choose a key on create (`customKey`), same characters `[0-9A-Za-z_-]`, users 6–32 chars, admins 1–32, case-sensitive. The role minimum is checked on the server (`customKeyError()`, 400). A key held by any row, tombstones included, is taken → 409.
- Expiry: the creator picks it (presets or a custom date). Users: at most 7 days. Admins: up to 365 days, or never (`expires_at` NULL). Rules live in `shared/utils/expiry.ts` and are enforced on the server by `resolveExpiry()`. Check liveness on every read through one `isLive()` helper. A scheduled Nitro task purges expired items: it wipes the payload (URL, text, creator, file) and sets `purged_at`, but keeps the row so the key stays taken. Short host: unknown key → 404, expired/disabled/deleted/purged → 410, any other non-key path → 404. These are one branded, self-contained HTML page (`server/utils/status-page.ts`), translated from `Accept-Language` into the app's 7 languages (`pickLocale()` and `LOCALES` in `shared/i18n/locales.ts`, the strings `statusPage.*` from `i18n/locales/`).
- App pages: `/` public landing (logged in → `/dashboard`), `/dashboard` create form + own items (Open always goes to `/view/:key`), `/view/:key` paste and file view and password prompt for protected items (public, noindex). Pastes and text files (#102) show their text escaped in a `<pre>` (a text file its first 100 KB, `textPreview`), with Preview (rendered Markdown: a paste whose creator checked "Markdown", `items.markdown`, or a `.md` file) and Raw, both opening the content host in a new tab; a paste also gets Download (`<key>.txt` or `<key>.md`). Every item's "Copy link" (the short URL) has a menu of its direct links on the content host (`CopyLinkButton`), none for a protected item. Its button row ends with Delete for the item's owner and Report for anyone else; the owner also sees their links there (target, Open in a new tab, never a redirect) and is never asked for a password (#100). Creating anything opens its `/view/:key`, which shows the password once: the form hands it over in memory (`useCreatedItem()`), never in the URL or storage. MVP scope and data model: `docs/specs/mvp.md`.
- Short-link redirects use 302/307, never 301 (browsers cache 301 forever).
- Creating anything requires Google login. File uploads are admin-only.
- File uploads (`docs/specs/files.md`) take two steps: `POST /api/files` (JSON metadata: expiry, custom key, quota and disk space checked) reserves the key with a pending item (`uploaded_at` null, not live), then `PATCH /api/files/:key/content` chunks (`Upload-Offset`, at most `chunkSize`, 10 MiB) append the bytes to the partial file, whose size is the offset; `HEAD` returns it, so the page resumes after a network error. A refused or cut-off chunk keeps the upload pending; a failure while finishing it (type, cap) tombstones the item. `DELETE /api/items/:key` cancels a pending upload, and the hourly task tombstones one idle for 24 hours. Purge, owner delete and the hourly orphan sweep also delete the bytes.
- Users are provider-agnostic: `provider` + `provider_user_id` (Google's `sub`, text), never an email or a name. Store no name, email or avatar (the avatar URL lives in the session only). The internal `users.id` never leaves the server: the session, UI, emails and runbook use `users.public_id`.
- Admin = `provider:id` entry listed in `NUXT_ADMIN_USERS` (e.g. `google:<sub>`). Check it only through a single `isAdmin()` helper. Never compare names or emails.
- Videos (#77, `docs/specs/files.md`, Transcoding): live as soon as uploaded, the original kept as uploaded unless its metadata was stripped (Privacy check, below). ffprobe reads every video at finish (unreadable → 415) and sets `original_playable`. It also stores an MP4 or WebM original's codecs (`original_codecs`), so the view page asks the visitor's browser (`canPlayType`) whether it plays the original early. Then one in-process worker (`server/utils/video-worker.ts`), one job at a time, writes `<key>.poster.jpg` and `<key>.transcoded.mp4` (H.264/AAC MP4, at most 1080p, no metadata; remuxed when already H.264 that fits) next to the original. No copy (`needs_transcode` false) for an MP4 every browser plays, within 1080p, with its index first: it would duplicate the file. `items.transcode_status` is `queued`/`running`/`done`/`failed`; a failed job keeps the item live. No length limit: ffmpeg is killed when its progress stalls for 5 minutes, or past `max(30 min, 4 × duration)`. ffmpeg always runs through `runProcess()` (`server/utils/video.ts`): an argument array, never a shell, `nice`, `-protocol_whitelist file`, the input format forced. The view page plays the transcoded version, the original meanwhile if browsers play it, else a placeholder; Copy and Download are button groups whose menus hold both versions (Download's button gets the original); a video that gets no copy has a plain Download button and a copy menu without "original".
- Password protection (#59): optional per link or paste, for any role. Only a hash is stored (`items.password_hash`, nuxt-auth-utils `hashPassword()`/`verifyPassword()`), wiped with the payload. Protected items never redirect from the short host: they go to `/view/:key`, which unlocks them through `POST /api/items/:key/unlock` (rate-limited in memory). Every visit asks again, except for the item's owner: `GET /api/items/:key` reads the session (`currentUser()`) and gives the signed-in creator the unlocked payload (`unlockedPayload()`, #100). Content is not encrypted. Files too (#76): before unlocking, `GET /api/items/:key` gives no name, size or type; the unlock returns a signed content URL (pastes too, #102: Preview, Raw, Download) (`?exp=&sig=`, HMAC-SHA256 with a key derived by HKDF from the app secret, `server/utils/content-signing.ts`) that works for 4 hours, never past the item's expiry, and the view page offers no direct link to copy.

## Security

- User content is served only from the user-content host, never from the app host. On the app host, paste text and a text file's preview render as escaped text only (`{{ }}` in a `<pre>`): never `v-html`, markdown or HTML rendering. The user-content host serves pastes too (#102, `servePaste()`): plain text, or the rendered Markdown page for a paste marked as Markdown, `?raw` for its text, `?download` as `<key>.txt`/`<key>.md`, no Range, the same headers and the same signed URLs when protected. For files, the user-content host serves `GET`/`HEAD /<key>` (`server/utils/content.ts`) with the detected `Content-Type` (text: `text/plain; charset=utf-8`), `X-Content-Type-Options: nosniff`, `Content-Security-Policy: sandbox; default-src 'none'; frame-ancestors 'none'` (video and audio drop `sandbox` and add `media-src 'self'`, so a file opened directly plays in Safari, whose media document needs its own script, and can fetch its own ranges; a video's `?transcoded` MP4 too, its `?poster` JPEG not), `Cache-Control: private, max-age=300`, `X-Robots-Tag: noindex, nofollow`, `Referrer-Policy: no-referrer` and `Cross-Origin-Resource-Policy: cross-origin`. Images, PDFs, text, videos and audio are `Content-Disposition: inline`, `?download` is `attachment`, archives are always `attachment`. File bytes answer Range requests (`server/utils/http-range.ts`, #73) with `Accept-Ranges: bytes` and `Last-Modified` (`uploaded_at`): one range → 206 with `Content-Range`, unsatisfiable → 416, several ranges, bad syntax or an `If-Range` other than `Last-Modified` → the whole 200; `HEAD` gets the same headers. User content is never framed, not even by the app: `/view/:key` shows images with `<img>`, videos with the browser's own `<video controls preload="metadata" playsinline>` and audio with `<audio controls preload="metadata">` (no player library, no autoplay), and links to PDFs and text (Open, new tab, `rel="noopener noreferrer"`), never an `<iframe>`. On the user-content host, Markdown files (`.md`, `.markdown`, at most 1 MB) are rendered by markdown-it with raw HTML off, in a scriptless sandboxed page (`server/utils/markdown-page.ts`: `text/html`, CSP `sandbox allow-popups allow-popups-to-escape-sandbox; default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'`, images shown as links, never loaded); `?raw` and `?download` send the source. The app host never renders user content. Everything else there is a plain-text 404 (410 for a file that isn't live): never the app or the branded status page. A password-protected file or paste is never served without a valid, unexpired signature (`exp`, `sig`, checked with `timingSafeEqual`), `?download`, `?transcoded` and `?poster` included: else a plain-text 403. It's sent with `Cache-Control: private, no-store`.
- Never log, store or return an item password, and never return its hash.
- Session cookie is host-only on the app host (no `Domain` attribute). `/api/*` exists only on the app host.
- Uploaded files are stored on disk named by key (`uploads/<key>`). The original filename lives only in the DB, sanitized (`sanitizeFileName()`), and never appears in URLs or logs. The type comes from the file's magic bytes (`detectFileType()`), never from the client's MIME type or the extension. Text has no magic bytes: it must be UTF-8 without NUL and carry an extension from the closed list (`detectTextFile()`); `.html`, `.svg`, `.xml` and `.js` are never text. SVG is never accepted. Video is MP4 (an allowlist of `ftyp` major brands), WebM (EBML DocType `webm`), MOV (`ftyp qt  `), 3GP (`ftyp 3g…`), Matroska (DocType `matroska`) or AVI (`RIFF…AVI `), each stored under its own type, then probed with ffprobe. Audio is MP3 (an ID3v2 tag or a layer III frame header), M4A (`ftyp M4A `), Ogg with a Vorbis or Opus first packet (never Theora), WAV or FLAC. Archives (zip, gzip, bzip2, xz, 7z, tar) are download only: never extracted, always `Content-Disposition: attachment`. A zip keeps its own extension (`report.docx`, none → `.zip`), but a zip whose last extension is on `EXECUTABLE_ZIP_EXTENSIONS` (`shared/utils/files.ts`: apps, HTML, executables, scripts) gets 415: a file is never served under a name the OS runs. Metadata (#96, `docs/specs/files.md`, Metadata): the File tab's Privacy check reads a picked image's, video's or audio file's metadata in the browser (`shared/media-metadata/`, byte ranges only, never trusted for the type) and shows it. Found: "remove" is unchecked by default; none found or unreadable (WebM, MKV, AVI): checked by default. `POST /api/files` stores `keepMetadata` (`items.keep_metadata`, omitted = strip). Unless kept, it's stripped at finish, before the file is live: JPEG, PNG, WebP and GIF by `stripImageMetadata()` (lossless, no re-encoding), video and audio by an ffmpeg remux into the same container (`stripArgs()`, `-c copy -map_metadata -1`, through `runProcess()`; unreadable → 415). AVIF is always stored as is.
- Staging hosts are behind Cloudflare Zero Trust. The app adds no extra gate for staging.
- `/robots.txt` is a server route (`server/routes/robots.txt.ts`): allow on the app host, `Disallow: /` on short-link, user-content and unknown hosts. Don't add `public/robots.txt`, it would shadow the route.

## Data

- Dev: `.data/db.sqlite` and `.data/uploads/` (gitignored). Bytes still arriving are in `<uploads>/.partial/<key>`, on the same filesystem, so finishing an upload is an atomic rename.
- Staging/production: each environment has its own `/data` volume.
- Paths always come from env: `NUXT_DATABASE_PATH`, `NUXT_UPLOADS_DIR`, `NUXT_MIGRATIONS_DIR`. Uploads keep a free-space reserve on that disk (`NUXT_UPLOADS_MIN_FREE_BYTES`, default 2 GiB): a create that would eat into it answers 507.
- Schema in `server/db/schema.ts`. After changing it, run `npm run db:generate` and commit the new migration in `server/db/migrations/`. Pending migrations are applied at startup.
- Open SQLite with `PRAGMA journal_mode = WAL` so it can be backed up while running.
- Backups, nginx and crons are managed outside this repo.

## Conventions

- Prettier formats (see `.prettierrc`), ESLint only lints. Don't enable `@nuxt/eslint` stylistic rules.
- Components use semantic colors only (`primary`, `neutral`, `text-muted`, `bg-elevated`, …), never palette names (`amber-500`) or hex values. The primary color is set only in `app/app.config.ts` (color) and `app/assets/css/main.css` (shade per mode). Hex values are allowed only in the icon generator, the files it writes, the short host's status page (`server/utils/status-page.ts`, fixed brand) and the language select's flags (`public/flags/`).
- i18n (`docs/specs/i18n.md`): the app host speaks the 7 languages in `shared/i18n/locales.ts` (en-US default and fallback), detected from the `lang` cookie, then `Accept-Language`/`navigator.languages`. Only the footer's language select writes the cookie (`useCookie: false`). Every user-visible string in `app/` goes through a key in `i18n/locales/<code>.json` (the layout so far; pages and components are #105) (every file has the keys of `en-US.json`, with the same `{placeholders}`), nested by area (`layout.*`, `footer.*`, …). Whole sentences only: never splice a translated word into another string; values go in `{placeholders}`. "Ephemeral" is never translated. The user-content host is never translated.
- Record non-trivial decisions in `docs/decisions.md` (date, decision, why).
- Docs and comments state what the app needs from its server (requirements, recommendations), never how the infra repo implements it: no infra paths, file names, users or env names.
- For bigger features, plan first. If the plan is worth keeping, save it as `docs/specs/<feature>.md`.
