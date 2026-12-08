# Items: links and pastes

What every item shares (keys, expiry, passwords, the quota, the lifecycle), and the two kinds made of text: links and pastes. Files build on it ([files.md](files.md)). Decisions and their reasons are in [decisions.md](../decisions.md).

A creator shortens a URL or creates a text paste. Both expire when the creator chooses: at most 7 days for users, up to a year or never for admins (#57). Keys are random unless the creator chooses one (#61). Creating anything requires signing in ([accounts.md](accounts.md#auth)).

## Pages (app host)

| Path         | Access          | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------ | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`          | public          | Landing page and "Sign in with Google". Logged-in users are redirected to `/dashboard`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `/dashboard` | logged in       | Create form (Link \| Paste tabs, plus File for admins: [files.md](files.md)), which opens the new item's `/view/:key` (#100). Below it, your live items: copy, open (always their `/view/:key`, #100), delete.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `/view/:key` | public, noindex | Paste text as escaped text in a `<pre>`, expiry, "Preview" (Markdown pastes) and "Raw" on the user-content host, "Copy text", "Copy link" with a menu of direct links (none when protected), "Download" (#102), and a "Report" button ("Delete", with a confirmation, for the item's owner, then back to `/dashboard`). Password prompt for protected links, pastes and files (#59, #76), never for the owner, and with no "Report": it comes with the other buttons once the content is shown (#110). The owner's links show their target with "Open" (new tab), "Copy link" and "Delete" instead of redirecting (#100). 404 unknown (and an unprotected link for anyone but its owner), 410 gone. An item that expires while the page is open switches to the 410 copy at once (#100). |

The other pages: `/terms` and `/privacy` ([i18n.md](i18n.md#legal-pages)), `/report` ([abuse.md](abuse.md#abuse-handling)). A file's view page: [files.md](files.md#viewing-on-the-app-host).

Paste text is never rendered as HTML or markdown on the app host (no `v-html`). The app host shows the text; the user-content host serves it (#102): plain text, or a rendered page for a paste marked as Markdown, plus `?raw` and `?download` ([files.md](files.md#user-content-host)).

## Data model

Drizzle + better-sqlite3, WAL. Timestamps are `integer({ mode: 'timestamp_ms' })`.

`items`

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

Indexes on `expires_at` and `created_by`. A file's columns: [files.md](files.md#data-model). `users`: [accounts.md](accounts.md#data-model). `reports`: [abuse.md](abuse.md#data-model).

### Item lifecycle

- **Live** = not disabled, deleted or purged, and `expires_at > now`. One `isLive()` helper, used on every read.
- **Tombstones:** purging wipes `target_url`, `content`, `password_hash` and `created_by` (a file's name, type and job state too: [files.md](files.md#data-model)) and sets `purged_at`. The row and its key stay, so a key is never handed out twice and the short host can answer 410 instead of 404.
- Owner delete: sets `deleted_at` and tombstones immediately. Only a live item can be deleted, or the owner's own pending upload, which cancels it ([files.md](files.md#upload-protocol)); anything else (unknown, not the caller's, expired, disabled, already gone) answers 404, so keys can't be probed and disabled items keep their payload for abuse review.
- Scheduled task `items:purge` (hourly): tombstones items that have expired, disabled ones included (they keep their payload only until they expire).

### Keys

`crypto.getRandomValues`, base62 with rejection sampling (no modulo bias), 7 chars. On a unique-constraint conflict, retry; after a few conflicts, use 8 chars.

Accepted keys are broader than generated ones: any key matching `^[0-9A-Za-z_-]{1,32}$` (`shared/utils/keys.ts`). This covers custom keys imported from a legacy project and user-chosen keys.

Chosen keys (#61): the create form's "Custom short URL" checkbox sends `customKey`. Same characters, case-sensitive, at most 32; at least 6 for users and 1 for admins (`customKeyError()`, re-checked on the server: 400, `custom_key_required` for an empty key (#112), `custom_key_chars` or `custom_key_too_short`). The insert is tried once under that key: if any row holds it, tombstones included, the answer is 409 (`custom_key_taken`) and nothing is inserted (no quota used). Availability is checked on submit only. No reserved words: short-host routes that aren't keys contain a `.`.

## Limits

- Errors (#106, [i18n.md](i18n.md#error-codes)): a refusal the page shows answers JSON with an English `message` and `data: { code, params? }`, which the page translates. The codes are named below. A body that fails its schema answers h3's own 400 ("Validation Error"), without a code: its `message` lists the zod issues, whose messages are `errors.*` keys. The forms check the same schemas first.
- URL: at most 2048 chars, `http`/`https` only, no `user:pass@`, not pointing at our own app, short or content hosts. Request bodies over 16 KiB are refused before parsing (413, `body_too_large`), and bodies without `Content-Length` with 411 (`content_length_required`).
- Paste: at most 100 KB (102 400 bytes of UTF-8, not characters), not blank. Request bodies over 1 MiB are refused before parsing (413, `body_too_large`), and bodies without `Content-Length` with 411 (`content_length_required`).
- Quota: 100 creates per user per 24 h, counted in the DB. Admins are exempt. Past it: 429, `quota_reached`, with `params: { limit, windowMs }`.
- Expiry (#57, `shared/utils/expiry.ts`): presets 10 minutes, 1 hour, 1 day, 1 week, 2 weeks, 1 month (30 d), 1 year (365 d), never, or a custom date and time. Default 1 week.
  - Users: 10 minutes to 1 week, never not allowed. Custom from 30 minutes to 7 days.
  - Admins: every preset, never included. Custom from 30 minutes to 365 days.
  - The server re-checks every choice (`resolveExpiry()`, 400 if not allowed: `expiry_never_not_allowed`, `expiry_too_long` with `params: { maxMs }`, or `expiry_out_of_range` with `params: { minMs, maxMs }`). It accepts a custom time up to 2 minutes under the minimum, for clock skew, but never past the maximum.
  - The dashboard reads the role from `GET /api/me` (`{ isAdmin }`) only to pick which options to show, and whether to show the File tab.
- Password (#59, `shared/utils/password.ts`, `shared/schemas/password.ts`): optional on create. Anything not blank, trimmed (at create and unlock), at most 128 characters. The form prefills a generated `[a-z]{6}-[a-z]{6}-[a-z]{6}`. Only the hash is stored.
  - `GET /api/items/:key` (public) feeds the view page: unknown → 404; unprotected link → 404, except for its owner, who gets its target; not live → 410; protected → metadata only (for a file, no name, size or type, #76), except for its owner, who also gets `unlocked`, what the unlock would return; unprotected paste → its text, its `markdown` flag and its `contentUrl` (#102); unprotected file → its metadata ([files.md](files.md#viewing-on-the-app-host)). Every response carries `owned`, true when the signed-in user created the item (#100). The session is optional: a banned user counts as signed out.
  - `POST /api/items/:key/unlock` (public), `{ password }`: 404 unknown or unprotected, 410 not live (even with the right password), 403 wrong password (`wrong_password`), else the text (with its `markdown` flag and a signed content URL, #102), the target or, for a file, its metadata and a signed content URL (#76, [files.md](files.md#password-protected-files)). Every attempt counts against an in-memory limit: 10 per 15 minutes per IP + key and 60 per hour per IP (429, `too_many_attempts`). No per-key cap across IPs, which would let anyone lock visitors out.
  - Nothing about an unlock is remembered: every visit asks again. The owner is never asked (#100): the dashboard already shows them the target, the start of the text and the file name.
- Custom key (#61): see Keys.

Validation uses one zod schema per form, shared by `UForm` and `readValidatedBody`.
