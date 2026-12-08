# MVP

Planned 2026-12-02. Tracked in the GitHub milestone **MVP**. Decisions are also logged in [decisions.md](../decisions.md).

## Scope

In:

- Shorten a URL or create a text paste. Both expire when the creator chooses: at most 7 days for users, up to a year or never for admins (#57). Keys are random unless the creator chooses one (#61).
- Short links: `<short-host>/:key` redirects to the target URL (link) or to `<app-host>/view/:key` (paste).
- Google login, required to create anything (GitHub until #54).
- Landing page, dashboard (create form + your own items), paste view page.
- Terms of Use, Privacy Policy, Report Abuse.

Out (later, only when asked): raw content and file uploads on the user-content host, admin UI, API docs (Swagger/OpenAPI), browser (Playwright) tests. File uploads are planned in [files.md](files.md) (milestone "File uploads").

The Terms of Use and the Privacy Policy (`shared/utils/legal.ts`, `/terms`, `/privacy`) describe current behavior only. Any change to what is stored or for how long (configurable or persistent expiry, file uploads, a new processor) updates both pages and `legal.lastUpdated` in the same PR.

## Pages (app host)

| Path         | Access          | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------ | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`          | public          | Landing page and "Sign in with Google". Logged-in users are redirected to `/dashboard`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `/dashboard` | logged in       | Create form (Link \| Paste tabs), which opens the new item's `/view/:key` (#100). Below it, your live items: copy, open (always their `/view/:key`, #100), delete.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `/view/:key` | public, noindex | Paste text as escaped text in a `<pre>`, expiry, "Preview" (Markdown pastes) and "Raw" on the user-content host, "Copy text", "Copy link" with a menu of direct links (none when protected), "Download" (#102), and a "Report" button ("Delete", with a confirmation, for the item's owner, then back to `/dashboard`). Password prompt for protected links, pastes and files (#59, #76), never for the owner, and with no "Report": it comes with the other buttons once the content is shown (#110). The owner's links show their target with "Open" (new tab), "Copy link" and "Delete" instead of redirecting (#100). 404 unknown (and an unprotected link for anyone but its owner), 410 gone. An item that expires while the page is open switches to the 410 copy at once (#100). |
| `/terms`     | public          | Terms of Use.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `/privacy`   | public          | Privacy Policy.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `/report`    | public          | Report Abuse form, prefilled from `?key=`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

Paste text is never rendered as HTML or markdown on the app host (no `v-html`). The app host shows the text; the user-content host serves it (#102): plain text, or a rendered page for a paste marked as Markdown, plus `?raw` and `?download` (docs/specs/files.md, User-content host).

## Host roles

`getHostRole(event)` compares the `Host` header with `runtimeConfig.public` and returns `app`, `short`, `content` or `unknown`. A Nitro middleware enforces:

- `app`: pages and `/api/*`. The API exists only here.
- `short`: `/` → 302 to the app host. `/:key` (any key matching `^[0-9A-Za-z_-]{1,32}$`) → redirect. Anything else → the branded 404 page (see Redirects).
- `content`: `GET`/`HEAD /:key` serves a file's bytes (see [files.md](files.md#user-content-host)). Anything else → plain-text 404.
- `unknown`: plain-text 404 for everything.

`/robots.txt` and `/health.json` answer on every host, including `127.0.0.1:3000`.

`/health.json` (#52) is the recommended container healthcheck target. It returns `status` (`up`, or `down` with 503 when `SELECT 1` fails), `service` (`ephemeral-web`), `host` (the `Host` header), `role`, `env` (`NUXT_ENVIRONMENT`), `version` (image tag, `dev` outside a CI image) and `built_at` (image build time, or `null`). It is sent with `Cache-Control: no-store`.

## Redirects

- Link → `302` to the target. Paste or password-protected link → `302` to `<app-host>/view/:key`. Both with `Cache-Control: no-store`, so disabling a link takes effect at once.
- Unknown key → `404`. Expired, disabled, deleted or purged → `410`. The body is a small, self-contained HTML page (#63, `server/utils/status-page.ts`): the mark and "Ephemeral", the message and a link back to the app, light or dark from `prefers-color-scheme`, no script. Its language comes from `Accept-Language`, matched on the primary subtag, from the app's languages (`shared/i18n/locales.ts`, [i18n.md](i18n.md)): en-US, es-ES, pt-BR, it-IT, fr-FR, ca-ES, el-GR, English otherwise (`Content-Language`, `Vary: Accept-Language`).

## Data model

Drizzle + better-sqlite3, WAL. Timestamps are `integer({ mode: 'timestamp_ms' })`.

`items` (issue: database foundation)

| Column          | Notes                                                                       |
| --------------- | --------------------------------------------------------------------------- |
| `id`            | integer PK                                                                  |
| `key`           | unique, `[0-9A-Za-z_-]{1,32}` (generated: base62, 7–8)                      |
| `kind`          | `link` \| `paste` \| `file`                                                 |
| `target_url`    | links only; wiped on purge                                                  |
| `content`       | pastes only; wiped on purge                                                 |
| `markdown`      | pastes only: rendered as Markdown on the content host (#102); kept on purge |
| `password_hash` | scrypt hash if password-protected (#59); wiped on purge                     |
| `created_by`    | → `users.id`; wiped on purge                                                |
| `created_at`    |                                                                             |
| `expires_at`    | nullable: null = never expires (admins only, #57)                           |
| `disabled_at`   | set by hand (SQL) after an abuse report                                     |
| `deleted_at`    | set when the owner deletes the item                                         |
| `purged_at`     | set when the payload is wiped; the row (tombstone) stays                    |

Indexes on `expires_at` and `created_by`.

`users` (#14, made provider-agnostic in #54): `id` integer PK (AUTOINCREMENT, never reused, internal only), `public_id` (random base62, 10 chars, unique: the account number users and the operator see), `provider` (`google`), `provider_user_id` (text: Google's `sub`), unique (`provider`, `provider_user_id`), `created_at`, `last_login_at`, `banned_at`. No name, email or avatar.

`reports` (issue: Report Abuse): `id`, `item_key` (free text, not a FK), `reason`, `details`, `reporter_email` (optional), `created_at`, `notified_at`. No IP addresses are stored.

### Item lifecycle

- **Live** = not disabled, deleted or purged, and `expires_at > now`. One `isLive()` helper, used on every read.
- **Tombstones:** purging wipes `target_url`, `content`, `password_hash` and `created_by` and sets `purged_at`. The row and its key stay, so a key is never handed out twice and the short host can answer 410 instead of 404.
- Owner delete: sets `deleted_at` and tombstones immediately. Only a live item can be deleted; anything else (unknown, not the caller's, expired, disabled, already gone) answers 404, so keys can't be probed and disabled items keep their payload for abuse review.
- Scheduled task `items:purge` (hourly): tombstones items that have expired, disabled ones included (they keep their payload only until they expire).

### Keys

`crypto.getRandomValues`, base62 with rejection sampling (no modulo bias), 7 chars. On a unique-constraint conflict, retry; after a few conflicts, use 8 chars.

Accepted keys are broader than generated ones: any key matching `^[0-9A-Za-z_-]{1,32}$` (`shared/utils/keys.ts`). This covers custom keys imported from a legacy project and user-chosen keys.

Chosen keys (#61): the create form's "Custom short URL" checkbox sends `customKey`. Same characters, case-sensitive, at most 32; at least 6 for users and 1 for admins (`customKeyError()`, re-checked on the server: 400, `custom_key_required` for an empty key (#112), `custom_key_chars` or `custom_key_too_short`). The insert is tried once under that key: if any row holds it, tombstones included, the answer is 409 (`custom_key_taken`) and nothing is inserted (no quota used). Availability is checked on submit only. No reserved words: short-host routes that aren't keys contain a `.`.

## Auth

- nuxt-auth-utils, Google OAuth with scopes **`openid profile`** (no email). The account is identified by Google's `sub`, never by email. Google also sends the name, which is never read. One OAuth client per environment, since the redirect URIs differ (`<app URL>/auth/google`; [deployment.md](../deployment.md#google-oauth-clients)).
- Session: `{ user: { publicId, avatarUrl } }`, sealed cookie, host-only on the app host. The avatar URL lives only here, never in the DB. The internal `users.id` never reaches the browser.
- The header shows the avatar only; the account menu shows `Account <publicId>`, which users quote in privacy requests.
- The users row is upserted on login. Banned users (`banned_at` set) can't log in, and `requireUser()` checks the ban on every create or delete, because sealed sessions can't be revoked (403, `account_banned`).
- Admin: `isAdmin()` reads `NUXT_ADMIN_USERS` (`provider:id` entries, e.g. `google:1102…`). Admins are exempt from the quota and get longer expiry options (Limits).

## Limits

- Errors (#106, [i18n.md](i18n.md#error-codes)): a refusal the page shows answers JSON with an English `message` and `data: { code, params? }`, which the page translates. The codes are named below. A body that fails its schema answers h3's own 400 ("Validation Error"), without a code: its `message` lists the zod issues, whose messages are `errors.*` keys. The forms check the same schemas first.
- URL: at most 2048 chars, `http`/`https` only, no `user:pass@`, not pointing at our own app, short or content hosts.
- Paste: at most 100 KB (102 400 bytes of UTF-8, not characters), not blank. Request bodies over 1 MiB are refused before parsing (413, `body_too_large`), and bodies without `Content-Length` with 411 (`content_length_required`).
- Quota: 100 creates per user per 24 h, counted in the DB. Admins are exempt. Past it: 429, `quota_reached`, with `params: { limit, windowMs }`.
- Expiry (#57, `shared/utils/expiry.ts`): presets 10 minutes, 1 hour, 1 day, 1 week, 2 weeks, 1 month (30 d), 1 year (365 d), never, or a custom date and time. Default 1 week.
  - Users: 10 minutes to 1 week, never not allowed. Custom from 30 minutes to 7 days.
  - Admins: every preset, never included. Custom from 30 minutes to 365 days.
  - The server re-checks every choice (`resolveExpiry()`, 400 if not allowed: `expiry_never_not_allowed`, `expiry_too_long` with `params: { maxMs }`, or `expiry_out_of_range` with `params: { minMs, maxMs }`). It accepts a custom time up to 2 minutes under the minimum, for clock skew, but never past the maximum.
  - The dashboard reads the role from `GET /api/me` (`{ isAdmin }`) only to pick which options to show.
- Password (#59, `shared/utils/password.ts`, `shared/schemas/password.ts`): optional on create. Anything not blank, trimmed (at create and unlock), at most 128 characters. The form prefills a generated `[a-z]{6}-[a-z]{6}-[a-z]{6}`. Only the hash is stored.
  - `GET /api/items/:key` (public) feeds the view page: unknown → 404; unprotected link → 404, except for its owner, who gets its target; not live → 410; protected → metadata only (for a file, no name, size or type, #76), except for its owner, who also gets `unlocked`, what the unlock would return; unprotected paste → its text, its `markdown` flag and its `contentUrl` (#102); unprotected file → its metadata (docs/specs/files.md). Every response carries `owned`, true when the signed-in user created the item (#100). The session is optional: a banned user counts as signed out.
  - `POST /api/items/:key/unlock` (public), `{ password }`: 404 unknown or unprotected, 410 not live (even with the right password), 403 wrong password (`wrong_password`), else the text (with its `markdown` flag and a signed content URL, #102), the target or, for a file, its metadata and a signed content URL (#76, docs/specs/files.md). Every attempt counts against an in-memory limit: 10 per 15 minutes per IP + key and 60 per hour per IP (429, `too_many_attempts`). No per-key cap across IPs, which would let anyone lock visitors out.
  - Nothing about an unlock is remembered: every visit asks again. The owner is never asked (#100): the dashboard already shows them the target, the start of the text and the file name.
- Custom key (#61, `shared/utils/keys.ts`): optional on create, `[0-9A-Za-z_-]`, users 6–32 chars, admins 1–32. Taken → 409, `custom_key_taken` (Keys).
- Report form: honeypot field and an in-memory per-IP rate limit (5 per hour, then 429, `too_many_reports`). An invalid report answers 400, `report_invalid`, with the zod `issues` next to the code. The IP comes from `X-Real-IP`, which the reverse proxy sets to the visitor's address (restored from the CDN's header when there is one), with the socket address as fallback.

Validation uses one zod schema per form, shared by `UForm` and `readValidatedBody`.

## Abuse handling

1. Anyone can report through `/report`. The report is stored in `reports`, and an email goes to `NUXT_ABUSE_NOTIFY_TO` through Resend's HTTP API (Nitro `$fetch`, no SDK). Without `NUXT_EMAIL_API_KEY`, the email is only logged (dev, tests) and `notified_at` stays null. Reports are deleted after 90 days by the hourly `reports:purge` task, as the Privacy Policy promises.
2. The operator acts with SQL on the VPS: set `items.disabled_at`, set `users.banned_at`. The runbook ([docs/operations.md](../operations.md)) holds the snippets.

## Testing

- Vitest + `@nuxt/test-utils`, three projects:
  - `unit`: pure logic (key generator, URL rules, `isLive`, host roles), node environment.
  - `integration`: DB helpers against a temporary SQLite file with the real migrations, no server.
  - `e2e`: HTTP against a real build with a temporary SQLite DB (`@nuxt/test-utils/e2e`).
- A test-only login handler is injected with `setup({ nuxtConfig: { serverHandlers: [...] } })`, so it never ships in the production image.
- Requests with a custom `Host` go through a small `node:http` helper (undici's `fetch` doesn't reliably let you set `Host`).
- `npm run test` runs in CI next to lint, format, typecheck and build.

## New environment variables

| Variable                                                         | Issue |
| ---------------------------------------------------------------- | ----- |
| `NUXT_APP_SECRET` (32+ chars, seals the session cookie)          | #14   |
| `NUXT_OAUTH_GOOGLE_CLIENT_ID`, `NUXT_OAUTH_GOOGLE_CLIENT_SECRET` | #54   |
| `NUXT_ADMIN_USERS` (comma-separated `provider:id` entries)       | #54   |
| `NUXT_EMAIL_API_KEY`, `NUXT_EMAIL_FROM`, `NUXT_ABUSE_NOTIFY_TO`  | #22   |
| `NUXT_UPLOADS_MIN_FREE_BYTES` (optional, default 2 GiB)          | #67   |

`NUXT_DATABASE_PATH` and `NUXT_UPLOADS_DIR` already exist. `NUXT_MIGRATIONS_DIR` (folder of the drizzle migrations applied at startup) is set by the Dockerfile and needs no per-environment value.

## Issues

Suggested order: #11 → #20 in sequence. #21 and #22 can run alongside #15–#20. Branding (#39 → #41, [branding.md](branding.md)) was added after them, then #54 (Google login replaces GitHub). #23 comes last.

| Issue | Title                                                    | Depends on |
| ----- | -------------------------------------------------------- | ---------- |
| #11   | Vitest + @nuxt/test-utils (unit + e2e), tests in CI      | –          |
| #12   | Host routing middleware and app shell                    | #11        |
| #13   | Database foundation: Drizzle, items table, key generator | #11        |
| #14   | GitHub login, users table, `isAdmin()`, ban check        | #12, #13   |
| #15   | Create short links (API + dashboard form)                | #14        |
| #16   | Short-host redirects (302, 404, 410)                     | #13, #15   |
| #17   | Create pastes (API + dashboard form)                     | #15        |
| #18   | Paste view page `/view/:key`                             | #17        |
| #19   | Dashboard: list and delete my items                      | #15, #17   |
| #20   | Scheduled purge of expired items (tombstones)            | #13        |
| #21   | Terms of Use and Privacy Policy (needs operator info)    | #12        |
| #22   | Report Abuse: form, reports table, email, ops runbook    | #13, #21   |
| #39   | Theme: amber primary color, system color mode            | –          |
| #40   | Logo mark: `AppLogo` in the header and landing page      | #39        |
| #41   | Favicons and app icons (static, dark version)            | #40        |
| #54   | Replace GitHub login with Google (provider-agnostic)     | #14        |
| #23   | Release MVP to production (checklist)                    | all        |
| #57   | Let users choose when content expires (after the MVP)    | –          |
| #59   | Password-protected links and pastes (after the MVP)      | –          |
