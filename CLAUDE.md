# ephemeral

URL shortener plus expiring text pastes and file sharing. Small solo project: keep it simple, no new dependency without a reason.

## Stack

- Nuxt 4 (`app/` for the frontend, `server/` for Nitro), Nuxt UI v4 + Tailwind v4, TypeScript
- `@nuxtjs/i18n` (7 languages, no URL prefix, `docs/specs/i18n.md`)
- SQLite via Drizzle ORM (drizzle-kit migrations) + better-sqlite3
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
- Workflows: `ci.yml` (every push), `image.yml` (manual build, tag `<branch-slug>-<sha7>`), `deploy.yml` (manual; production only accepts `main-<sha7>` tags). Details and the VPS contract are in `docs/deployment.md`.
- Deploys are manual. Don't add auto-deploy or moving tags like `latest` without asking.

## Working on an issue

Work is tracked as GitHub issues, grouped by milestone ("MVP" shipped and is closed; current: "File uploads"). Each issue is one PR. When asked to implement an issue:

- Read the issue (`gh issue view <n>`) and the spec it points to (`docs/specs/items.md`, `docs/specs/files.md`, ...) first. If an issue listed under "Depends on" isn't merged into `develop` yet, stop and say so.
- Branch off an up-to-date `develop`: `feature/<n>-<slug>` (or `fix/`, `chore/`, `docs/`).
- Plan first when the issue spans several areas (DB, auth, a new dependency). Stay within the issue's scope: its "Out of scope" list is binding. Ask before adding a dependency the issue doesn't name.
- Owner input marked `TODO` in an issue (names, addresses, provider choices): ask, don't invent.
- Write the tests the issue lists. Run `lint`, `format:check`, `typecheck`, `build` and `test` before pushing.
- If the implementation departs from the issue or the spec, record why in `docs/decisions.md`, update the spec if it no longer holds (see Docs), and leave a comment on the issue.
- Commit locally, then stop. Push and open the PR only when asked. The PR goes into `develop` with `Closes #<n>` in the body. Never merge it.

## Hosts

One app serves all three hosts. Nitro middleware routes by `Host` header ([hosts.md](docs/specs/hosts.md#host-roles)). Never hardcode hosts: read them from `runtimeConfig.public` (`appUrl`, `shortUrl`, `contentUrl`; env `NUXT_PUBLIC_APP_URL`, `NUXT_PUBLIC_SHORT_URL`, `NUXT_PUBLIC_CONTENT_URL`).

| Role         | Dev                          | Staging                                | Production                     |
| ------------ | ---------------------------- | -------------------------------------- | ------------------------------ |
| App UI       | `localhost:3000`             | `ephemeral.staging.afonso.dev`         | `ephemeral.afonso.dev`         |
| Short links  | `fns.localhost:3000`         | `staging.fns.fyi`                      | `fns.fyi`                      |
| User content | `usercontent.localhost:3000` | `ephemeral.staging.fnsusercontent.fyi` | `ephemeral.fnsusercontent.fyi` |

## Domain rules

Each rule links to the spec section that holds its details.

- One `items` table and one key namespace for `link`, `paste` and `file`. `<short-host>/:key` redirects to the target URL (link) or to the item's page on the app host (paste, file). Data model: [items.md](docs/specs/items.md#data-model).
- Keys: generated keys are random base62, 7–8 chars. Never sequential. The app accepts any key matching `^[0-9A-Za-z_-]{1,32}$` (legacy custom keys, imported), checked only through `shared/utils/keys.ts`. Never reuse a key: rows are tombstoned, never deleted.
- Custom keys (#61): creators may choose a key (`customKey`). The role's minimum length is checked on the server (`customKeyError()`), and a key held by any row, tombstones included, is taken (409). [items.md, Keys](docs/specs/items.md#keys).
- Expiry: the creator picks it. Users: at most 7 days. Admins: up to 365 days, or never (`expires_at` NULL). Rules live in `shared/utils/expiry.ts` and are enforced on the server by `resolveExpiry()`. Check liveness on every read through one `isLive()` helper. A scheduled Nitro task purges expired items: it wipes the payload and sets `purged_at`, but keeps the row so the key stays taken. [items.md, Item lifecycle](docs/specs/items.md#item-lifecycle).
- Short host: unknown key → 404, expired/disabled/deleted/purged → 410, any other non-key path → 404, as one branded, self-contained page (`server/utils/status-page.ts`), translated from `Accept-Language` into the app's 7 languages. [hosts.md, Redirects](docs/specs/hosts.md#redirects).
- Short-link redirects use 302/307, never 301 (browsers cache 301 forever).
- App pages: `/` public landing (logged in → `/dashboard`), `/dashboard` create form + own items, `/view/:key` each item's page (public, noindex). The owner is never asked for a password (#100). Creating anything opens its `/view/:key`, which shows the password once: the form hands it over in memory (`useCreatedItem()`), never in the URL or storage. [items.md, Pages](docs/specs/items.md#pages-app-host), and for files [files.md, Viewing on the app host](docs/specs/files.md#viewing-on-the-app-host). UI labels quoted in these rules ("Copy link", "Preview", "Raw", "Open", "Download", …) are the en-US text: each language has its own (`i18n/locales/`).
- Creating anything requires Google login. File uploads are admin-only (until #78).
- File uploads take two steps: `POST /api/files` reserves the key with a pending item (not live), then `PATCH /api/files/:key/content` appends the bytes in chunks, and `HEAD` lets the page resume. Purge, owner delete, a cancelled or abandoned upload and the hourly orphan sweep also delete the bytes. [files.md, Upload protocol](docs/specs/files.md#upload-protocol).
- Users are provider-agnostic: `provider` + `provider_user_id` (Google's `sub`, text), never an email or a name. Store no name, email or avatar (the avatar URL lives in the session only). The internal `users.id` never leaves the server: the session, UI, emails and runbook use `users.public_id`. [accounts.md](docs/specs/accounts.md).
- Admin = `provider:id` entry listed in `NUXT_ADMIN_USERS` (e.g. `google:<sub>`). Check it only through a single `isAdmin()` helper. Never compare names or emails. What admins get: [accounts.md, Auth](docs/specs/accounts.md#auth).
- Videos (#77): live as soon as uploaded; ffprobe reads every video at finish (unreadable → 415). One in-process worker (`server/utils/video-worker.ts`), one job at a time, writes a poster and, unless the original already plays in every browser, a transcoded MP4 next to the original. A failed job keeps the item live. No length limit: a stalled or overlong ffmpeg is killed. ffmpeg always runs through `runProcess()` (`server/utils/video.ts`): an argument array, never a shell, `nice`, `-protocol_whitelist file`, the input format forced. [files.md, Transcoding](docs/specs/files.md#transcoding).
- Password protection (#59, #76): optional per item, for any role. Only a hash is stored (`items.password_hash`, nuxt-auth-utils `hashPassword()`/`verifyPassword()`), wiped with the payload. Protected items never redirect from the short host: `/view/:key` unlocks them (`POST /api/items/:key/unlock`, rate-limited). Every visit asks again, except for the item's owner (#100). Content is not encrypted. A protected file's or paste's content is reached only through a short-lived signed URL (`server/utils/content-signing.ts`), never valid past the item's expiry, and the view page offers no direct link to copy. Before unlocking, the API gives no file name, size or type. [items.md, Limits](docs/specs/items.md#limits), [files.md, Password-protected files](docs/specs/files.md#password-protected-files).

## Security

- User content is served only from the user-content host, never from the app host. On the app host, paste text and a text file's preview render as escaped text only (`{{ }}` in a `<pre>`): never `v-html`, markdown or HTML rendering. The app host never renders user content.
- The user-content host serves files and pastes (`server/utils/content.ts`) with the type detected on upload, `X-Content-Type-Options: nosniff` and a CSP with `default-src 'none'` and `frame-ancestors 'none'`, sandboxed except for video and audio. Archives are always `Content-Disposition: attachment`. Everything else there is a plain-text 404 (410 for an item that isn't live): never the app or the branded status page. Every header, Range and its exceptions: [files.md, User-content host](docs/specs/files.md#user-content-host).
- User content is never framed, not even by the app: `/view/:key` shows images with `<img>`, videos and audio with the browser's own `<video>` and `<audio>` (no player library, no autoplay), and opens PDFs (Open) and text (Preview, Raw) in a new tab (`rel="noopener noreferrer"`), never in an `<iframe>`.
- Markdown (`.md` files, Markdown pastes) is rendered only on the user-content host, by markdown-it with raw HTML off, in a scriptless sandboxed page (`server/utils/markdown-page.ts`); images are shown as links, never loaded. [files.md, Rendered Markdown](docs/specs/files.md#rendered-markdown).
- A password-protected file or paste is never served without a valid, unexpired signature (checked with `timingSafeEqual`), `?download`, `?transcoded` and `?poster` included: else a plain-text 403. It's never cached (`Cache-Control: private, no-store`).
- Never log, store or return an item password, and never return its hash.
- Session cookie is host-only on the app host (no `Domain` attribute). `/api/*` exists only on the app host.
- Uploaded files are stored on disk named by key (`uploads/<key>`). The original filename lives only in the DB, sanitized (`sanitizeFileName()`), and never appears in URLs or logs.
- The type comes from the file's magic bytes (`detectFileType()`), never from the client's MIME type or the extension. Text has no magic bytes: it must be UTF-8 without NUL and carry an extension from the closed list (`detectTextFile()`); `.html`, `.svg`, `.xml` and `.js` are never text. SVG is never accepted. Archives are never extracted. A zip whose last extension is on `EXECUTABLE_ZIP_EXTENSIONS` (`shared/utils/files.ts`) gets 415: a file is never served under a name the OS runs. Formats and signatures: [files.md, Type detection](docs/specs/files.md#type-detection).
- Metadata (#96): the File tab's Privacy check reads a picked image's, video's or audio file's metadata in the browser (never trusted for the type) and lets the uploader keep it; an omitted `keepMetadata` means strip. Unless kept, it's stripped at finish, before the file is live: images losslessly (`stripImageMetadata()`), video and audio by an ffmpeg remux through `runProcess()`. AVIF is always stored as is. [files.md, Metadata](docs/specs/files.md#metadata).
- Staging hosts are behind Cloudflare Zero Trust. The app adds no extra gate for staging.
- `/robots.txt` is a server route (`server/routes/robots.txt.ts`): allow on the app host, `Disallow: /` on short-link, user-content and unknown hosts. Don't add `public/robots.txt`, it would shadow the route.

## Data

- Dev: `.data/db.sqlite` and `.data/uploads/` (gitignored). Bytes still arriving are in `<uploads>/.partial/<key>`, on the same filesystem, so finishing an upload is an atomic rename.
- Staging/production: each environment has its own `/data` volume.
- Paths always come from env: `NUXT_DATABASE_PATH`, `NUXT_UPLOADS_DIR`, `NUXT_MIGRATIONS_DIR`. Uploads keep a free-space reserve on that disk: a create that would eat into it answers 507 ([deployment.md](docs/deployment.md#server-requirements)).
- Schema in `server/db/schema.ts`. After changing it, run `npm run db:generate` and commit the new migration in `server/db/migrations/`. Pending migrations are applied at startup.
- Open SQLite with `PRAGMA journal_mode = WAL` so it can be backed up while running.
- Backups, nginx and crons are managed outside this repo.

## Conventions

- Prettier formats (see `.prettierrc`), ESLint only lints. Don't enable `@nuxt/eslint` stylistic rules.
- Components use semantic colors only (`primary`, `neutral`, `text-muted`, `bg-elevated`, …), never palette names (`amber-500`) or hex values. The primary color is set only in `app/app.config.ts` (color) and `app/assets/css/main.css` (shade per mode). Hex values are allowed only in the icon generator, the files it writes, the short host's status page (`server/utils/status-page.ts`, fixed brand) and the language select's flags (`public/flags/`).
- i18n: the app host speaks the 7 languages in `shared/i18n/locales.ts` (en-US default and fallback). Only the footer's language select writes the `lang` cookie. Every user-visible string in `app/` goes through a key in `i18n/locales/<code>.json`, present in all 7 files: text, `aria-label`, placeholders, `useSeoMeta`, `alt`. Whole sentences only: never splice a translated word, or a kind's name, into another string. Durations, sizes and dates come from `Intl` in the page's locale, never plural keys or `toLocaleString()` in a template. Errors the page shows are codes: the server throws `apiError(status, code, params?)`, never `createError` with English for the UI. "Ephemeral" is never translated. The user-content host is never translated. The machinery is in `docs/specs/i18n.md`; before adding, changing or translating a message, read `docs/specs/i18n-style.md`.
- Legal pages: the Terms of Use and the Privacy Policy have one template per language (`app/legal/<code>/Terms.vue`, `Privacy.vue`), and the English version binds. They describe current behavior only: any change to what is stored or for how long updates them in the same PR. When a change updates all 7 versions and `legal.lastUpdated`, and when only one: [i18n.md, Legal pages](docs/specs/i18n.md#legal-pages).

## Docs

Each fact has one home. Everywhere else, link to it (relative link, with the section's anchor) instead of restating it.

| What                                                                  | Home                       |
| --------------------------------------------------------------------- | -------------------------- |
| Links, pastes, keys, expiry, passwords, the quota, limits, item pages | `docs/specs/items.md`      |
| Files: formats, upload protocol, the user-content host, transcoding   | `docs/specs/files.md`      |
| Host routing, short-link redirects, `/health.json`                    | `docs/specs/hosts.md`      |
| Sign-in, users, bans, what admins get                                 | `docs/specs/accounts.md`   |
| Abuse reports                                                         | `docs/specs/abuse.md`      |
| Language machinery, error codes, legal pages                          | `docs/specs/i18n.md`       |
| Writing and translating messages                                      | `docs/specs/i18n-style.md` |
| Logo, colors, icons, the status page's look                           | `docs/specs/branding.md`   |
| Branches, CI, images, deploys, server requirements, env vars          | `docs/deployment.md`       |
| The operator's runbook (SQL)                                          | `docs/operations.md`       |
| Dev setup, scripts, tests                                             | `README.md`                |
| Decisions, their reasons, and history                                 | `docs/decisions.md`        |
| Rules for agents and code conventions                                 | this file                  |

- One spec per feature, never per phase or milestone.
- The docs are the source of truth for how the app works. A GitHub issue is a plan, a snapshot of when it was written: once it's implemented or closed it's a past reference, and it's never updated to follow the docs.
- Specs describe the current state only. When behavior changes, edit the sentence that no longer holds, in place. Never add changelog text to a spec: no dates, "Planned …", "replanned", "since #NN", "now", "no longer", "as before", "X is gone", step or issue tables, acceptance lists. A bare `(#NN)` naming the issue behind a rule is fine.
- Log decisions in `docs/decisions.md`, newest first, under the date: the decision, who made it (owner or Claude) and why. Never delete or rewrite an old entry. When a later decision replaces one, append `_Superseded YYYY-MM-DD (#NN): what replaced it._` (or `_Superseded in part …_`) to the old bullet.
- Before adding a fact, look for its home (`grep -rn` over `CLAUDE.md`, `README.md` and `docs/`). Extend it there; never restate it in a second file. Keep section headings stable: code comments and links cite them by name.
- This file holds rules, one line each where possible, with a link to the spec section that holds the details. Don't copy header values, status codes, error codes, caps or UI inventories here.
- When a spec and the code disagree, don't silently change either to match the other: sometimes the code is the bug. Work out which is wrong, ask the owner if it isn't clear, and record the outcome.
- For bigger features, plan first. If the plan is worth keeping, save it as `docs/specs/<feature>.md`, and once the feature ships, rewrite it as current state: open steps stay as links to their issues.
- Docs and comments state what the app needs from its server (requirements, recommendations), never how the infra repo implements it: no infra paths, file names, users or env names.
