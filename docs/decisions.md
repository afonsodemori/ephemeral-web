# Decisions

Short log of decisions and why. Newest first.

## 2026-12-03

- **Branding** (spec: [specs/branding.md](specs/branding.md)): an original "dissolving clock" mark, a stock Tailwind `amber` primary (amber-700 in light mode, amber-400 in dark mode) and favicons. Color mode follows the device, with no toggle. Three issues in the MVP milestone (theme, logo, static icons), so production doesn't launch with the Nuxt starter favicon.
- **Static icons are the dark version: an amber-400 mark on a neutral-900 tile**, for `favicon.svg`, `favicon.ico` and `apple-touch-icon.png` alike. The bare amber-400 mark is only 1.7:1 on a white browser tab, and the tile reads on light and dark tabs. This replaces the brief's `favicon.svg` that switched colors with `prefers-color-scheme`. These files and their generator are the only place hex colors are allowed. They're the fixed brand; everything else takes its color from the theme, so users can pick a color later.
- **The PNG and ICO icons come from a committed generator that uses Node built-ins only** (`scripts/generate-icons.ts`). No image tool is installed and none is worth a dependency. The generator reads the same geometry module as `AppLogo`, so the icons can be rebuilt when the mark changes.
- **The clock hand is cut out with `fill-rule="evenodd"`, not a mask.** The SVG has no element IDs, so several logos on one page can't collide and `useId()` isn't needed.
- **The theme and the logo are tested end to end on the SSR HTML, not with component unit tests.** Unit tests run in plain Node without `@vue/test-utils` or a DOM, and `app.config.ts` needs Nuxt's `defineAppConfig`. A component-test setup would add dev dependencies for a handful of assertions.
- **Report keys are extracted without checking the host** (#22). The form accepts a bare key, a short URL or a view URL, with or without the scheme, and keeps only the key. The shared zod schema can't read runtime config, and a URL from another environment, or with a typo in the host, still names the key. Unknown keys are stored too.
- **`notified_at` means the email provider accepted the email** (#22). Without `NUXT_EMAIL_API_KEY` (dev, tests) the email is only logged and `notified_at` stays null, so unsent reports are easy to find. A failed email is logged with the report ID only, never the details, and doesn't fail the request.
- **The report rate limit counts every POST** (#22), invalid ones included, at 5 per hour per IP, in memory only. A burst of malformed requests is as much abuse as valid ones. The IP comes from `X-Real-IP`, not `X-Forwarded-For` as the issue said. The reverse proxy must set `X-Real-IP` to the visitor's address, overwriting the client's value. Proxies and CDNs append to `X-Forwarded-For`, so its first entry is whatever the client sent. Behind a CDN, the proxy must restore the visitor's IP from the CDN's header, trusted only from the CDN's ranges (docs/deployment.md). The Privacy Policy now says the IP is held in memory for up to an hour.
- **`NUXT_EMAIL_API_URL` overrides Resend's endpoint** (#22). It defaults to `https://api.resend.com/emails` and exists so e2e tests can point the server at a local mock: one test proves that no request is made without an API key, another checks the email that is sent.
- **`legal` moved to `shared/utils/legal.ts`** (#22), so the server's `reports:purge` task reads the same `reportRetentionDays` as the Privacy Policy. The task runs hourly next to `items:purge`.
- **The sign-in notice sits under a new hero button, not the header button** (#21). The issue asked for "By signing in you agree…" next to "Sign in with GitHub", but the only such button was the small one in the header, where a line of text is cramped, especially on mobile. The landing hero now has its own "Sign in with GitHub" button with the notice under it; the header button stays.
- **The legal pages describe what the service does today** (#21). Configurable or permanent expiry comes after the MVP, and promising behavior that doesn't exist would make the policy inaccurate. So the pages describe retention through each item's own expiry (shown at creation and in the dashboard) and state today's limit once ("today it is at most 7 days"). When the feature ships, only that clause and `lastUpdated` change, in the same PR. No notice period is planned before release, since the new option is each user's choice for their own new items and existing items keep their expiry. Their facts (operator, addresses, retention) live in `app/utils/legal.ts` (now `shared/utils/legal.ts`).
- **Resend delivers abuse-report emails** (#21, for #22). The Privacy Policy must name its processors, and it ships before #22, so the provider is picked now.
- **Retention: abuse reports 90 days, server logs and backups at most 30 days** (#21). The policy says so, which means backups also hold purged or deleted data for up to 30 days. Report deletion is #22's job; log and backup rotation is handled on the server, outside this repo.

## 2026-12-02

- **A paste is at most 100 KB = 102 400 bytes of UTF-8** (#17). Counted with `TextEncoder`, so the dashboard counter and the server agree, and multi-byte text can't slip past a character count. Content is stored as typed (no trim), but blank text is rejected.
- **Request bodies are capped before parsing** (#17). h3's `readBody` buffers the whole stream, so `assertBodySize()` checks `Content-Length` first: over the cap → 413, no `Content-Length` (chunked) → 411. Node never reads past a declared length, so the header is a real bound. The cap for `POST /api/pastes` is 1 MiB, not 100 KB, because JSON escaping can inflate text up to 6×; the exact limit is zod's job (→ 400).
- **e2e tests run at most 4 files at a time** (#17). Each file builds the app and starts its own server; with 7 files in parallel the 8 GB devcontainer ran out of memory.
- **`NUXT_APP_SECRET` instead of `NUXT_SESSION_PASSWORD`** (#14). nuxt-auth-utils 0.6 seals the session with a secret derived from Nuxt's `appSecret` and ignores `NUXT_SESSION_PASSWORD`, which the issue and spec named. Dev generates the secret, and builds require it. The session cookie is `nuxt-auth-session`, host-only (no `Domain`).
- **The OAuth callback URL comes from `NUXT_PUBLIC_APP_URL`** (#14). nuxt-auth-utils otherwise builds it from the request, which behind nginx depends on `X-Forwarded-Proto`. Reading it from config needs nothing from the proxy and can't drift from the registered callback.
- **One `signIn()` for login, ban check included** (#14). It upserts the user, refuses a banned one with a 403 and no session, then sets the session. The GitHub callback and the e2e test login fixture both call it, so the tests run the real login path minus GitHub. `requireUser()` checks the ban again on every call, since sealed sessions can't be revoked.
- **Logout uses the module's `DELETE /api/_auth/session`** (#14), through `useUserSession().clear()`. No custom route.
- **Test-only server handlers live in `test/fixtures/server/`** (#14), outside `server/`, and are added only through `setup({ nuxtConfig: { serverHandlers } })`. The server tsconfig includes that folder (`nitro.typescript.tsConfig`) so they typecheck with Nitro's auto-imports. A host-routing test asserts that `/__test/login` 404s in a normal build.

- **Migrations ship as SQL files next to the server and run at startup** (#13). A Nitro plugin calls drizzle's migrator on `runtimeConfig.migrationsDir` (`NUXT_MIGRATIONS_DIR`, default `server/db/migrations`). The Dockerfile copies the folder to `/app/migrations` and sets the env var, because drizzle's migrator reads files and `.output` doesn't contain them.
- **The pure DB code takes `db` as an argument** (#13). `openDb(path)` lives in `server/db/client.ts`, and `insertWithUniqueKey(db, …)` and `tombstone(db, key)` take the database explicitly. Only `useDb()` (`server/utils/db.ts`) reads `runtimeConfig`. It's the same split as `host-role.ts`/`host.ts`: tests import the pure modules, and `nuxt typecheck` checks them without Nitro's auto-imports. Callers write `tombstone(useDb(), key)`.
- **`items.kind` has a `CHECK` constraint** (#13), so a hand-written SQL fix can't store an unknown kind.
- **`isLive()` treats a null `expires_at` as live** (#13). That's the persistent-item case the schema leaves room for. Disabled, deleted or purged still wins.
- **DB tests without a server run as their own vitest project, `integration`** (#13). They're too slow and touch disk too much for `unit`, but they don't need a build like `e2e`. Every e2e server gets a temporary database through `testEnv()`.
- **Dependency install scripts never run: `npm ci --ignore-scripts` in the Dockerfile and CI** (#13). The devcontainer's npm already blocks them (`allow-scripts` is empty), and lint, tests and build all pass without them. better-sqlite3 13 ships N-API prebuilds (including linux-arm64) that Nitro traces into `.output`, esbuild gets its binary from a platform package, and vue-demi's script only matters for Vue 2. The first image build failed because npm in Docker ran better-sqlite3's implicit `node-gyp rebuild` with no Python in `node:24-slim`. Blocking scripts everywhere keeps the image the same as what was tested, keeps the build stage toolchain-free, and closes the usual way a compromised package runs code at install time. A future dependency that really needs its script gets an explicit `npm rebuild <pkg>` step. CI runs `nuxt prepare` itself, since `--ignore-scripts` also skips our `postinstall`.
- **Host matching is a pure `resolveHostRole(host, urls)`** in `server/utils/host-role.ts`, wrapped by `getHostRole(event)` (#12). Nitro's auto-imports (`useRuntimeConfig`) don't exist outside a Nitro build, so the pure part is what unit tests cover. Matching is exact on `host:port`, case-insensitive, and reads only `Host`, never `X-Forwarded-Host`.
- **Non-app hosts answer 404 as plain text from the host middleware**, not through `createError` (#12). Nuxt's error page would render the app shell (its HTML and JS) on the short-link and user-content hosts.
- **`X-Frame-Options: DENY` on the app host, dev included** (#12). Nuxt DevTools isn't installed, so no same-origin iframe needs an exception.
- **`@tiptap/*` removed from `package.json`** (#12). They're dependencies of `@nuxt/ui`, so listing them again only added Dependabot noise.
- **Squash into `develop`, merge commits between `develop` and `main`.** One commit per issue keeps `develop` readable and easy to revert. Squashing between the long-lived branches would make them diverge and break the next release PR, so releases and back-merges keep a merge commit.
- **`@types/node` as a devDependency** (#11). The `Host`-header test helper uses `node:http`, and test files must be typechecked, so the node tsconfig (tests, `vitest.config.ts`) gets `types: ['node']`. Pinned to `^24` to match the Node version in CI and Docker.
- **Test files are typechecked through `typescript.nodeTsConfig.include`** in `nuxt.config.ts`, so `nuxt typecheck` covers `test/**` and `vitest.config.ts` without a separate tsconfig.
- **MVP scope** (spec: [specs/mvp.md](specs/mvp.md)): links and text pastes, always expiring after 7 days, GitHub login to create, Terms, Privacy, Report Abuse. Raw content, file uploads, custom keys, persistent links and an admin UI wait until after the MVP. Small issues in the GitHub milestone "MVP", so each lands as its own PR.
- **`/` is a public landing page, `/dashboard` is home when logged in.** Every user is logged in, so the create form and the user's own items share one page. Users can delete their own items, which the Privacy Policy can then promise.
- **Paste text is rendered as escaped text only** (`<pre>{{ }}</pre>`, never `v-html` or markdown). The app host shows text and never serves user content as a document. Rendered or raw content belongs on the user-content host, later.
- **Expired items become tombstones instead of being deleted.** Purging wipes the URL, the paste text and the creator, but keeps the row and its key. This removes the conflict between "never reuse keys" and "purge expired rows", and lets the short host answer 410 (gone) instead of 404 (never existed).
- **Abuse reports are stored and emailed; acting on them is manual SQL for now.** No admin UI in the MVP. The email goes through an HTTP email API with Nitro's `$fetch`, so no SDK or SMTP dependency. Banning needs a `users` table, because sealed-cookie sessions can't be revoked, so the ban is checked on login and on every write.
- **GitHub OAuth with no scopes.** Only the public profile is needed; not storing emails keeps the Privacy Policy short.
- **Testing: Vitest + @nuxt/test-utils, unit and e2e (HTTP against a real build), in CI.** No Playwright until the UI settles. The test login route is injected only in the test build, so it can't ship.
- **No Swagger/OpenAPI.** The API has one client (the app's own forms) and cookie auth, so tests are worth more. Revisit if a token-based public API comes.
- **zod for validation.** One schema per form, shared by Nuxt UI's `UForm` and the server's `readValidatedBody`.

## 2026-12-01

- **Preview environment renamed to staging.** "Staging" is what the server side already calls this environment for other apps. Hosts: `ephemeral.staging.afonso.dev`, `staging.fns.fyi`, `ephemeralusercontent.staging.demori.xyz`. The GitHub Environment and the Deploy workflow option are `staging` too.
- **The deploy script lives on the server, outside this repo**, and recreates only this service, waiting for a healthcheck and rolling back to the previous tag if it fails. The deploy key's forced command is the security boundary, not the user it belongs to: on a Docker host, deploying needs root-equivalent access anyway.
- **Dependabot runs monthly, with grouped updates.** GitHub Actions bumps arrive as one PR. npm minor and patch bumps arrive as one PR, and each npm major bump gets its own PR so a breaking change can be reviewed alone. Monthly keeps the noise low. Security fixes don't wait for the schedule.

## 2026-11-30

- **Branches: feature → `develop` → `main`.** Hotfixes branch off `main` and are merged back into `develop`. `main` and `develop` require a PR and a passing `check`. Zero approvals, since it's a solo project.
- **Checks on every push; builds and deploys are manual.** No auto-deploy for now. Every push gets feedback, and deploying stays a deliberate step.
- **Checks: eslint, prettier, `nuxt typecheck`, build.** Adds `vue-tsc` as a dev dependency, because `nuxt typecheck` needs it.
- **Images built on a native arm64 runner** (`ubuntu-24.04-arm`, free for public repos). The VPSes are ARM. No QEMU emulation, so builds are faster.
- **Immutable tags `<branch-slug>-<sha7>`, no `latest`.** A tag is one commit, so deploys are reproducible and rollback means deploying an older tag.
- **Public GHCR package.** The repo is public anyway, and the VPSes pull without holding any registry credentials.
- **Deploy over SSH with a forced command.** Each environment has its own key, and that key can only run the server's deploy script with a tag argument. The script owns the compose and env files. This repo doesn't ship VPS files.
- **Production accepts only `main-*` images and needs approval** (GitHub Environment with a required reviewer, limited to `main`). Preview accepts any branch's image.

## 2026-11-29

- **SQLite on a single Node server.** One VPS, small project; no database server needed.
- **Drizzle ORM + better-sqlite3.** Typed schema and migrations via drizzle-kit; better-sqlite3 ships prebuilt linux-arm64 binaries.
- **nuxt-auth-utils for GitHub OAuth.** Sealed cookie sessions, no sessions table.
- **Hosting: Docker Compose on Oracle Cloud VPSes, behind nginx.** _(Corrected 2026-11-30: preview and production are on separate VPSes.)_ One VPS per environment, all running the same image, each with its own `/data` volume. nginx is already on the VPS, so it's the reverse proxy. It must forward the original `Host` header, since the app routes by host.
- **Backups are handled outside this repo**, with nginx and crons. This repo only keeps the DB backup-friendly: WAL mode, path from env, `/data` mounted from a host folder so a host cron can reach it.
- **Three hosts per environment** (app, short links, user content). User content lives on a separate registrable domain (`demori.xyz`) so uploaded content can never reach the app's cookies.
- **Preview behind Cloudflare Zero Trust.** Access control happens at the edge; the app doesn't gate preview itself.
- **robots.txt depends on the host.** Allowed on the app host, disallowed on short-link and user-content hosts. Served by a server route because one image serves every host and environment.
- **One key namespace** for links, pastes and files. One key generator, one expiry check, every item gets a short URL.
- **Everything expires within 7 days for now.** Schema allows `expires_at = NULL` so admin-only persistent links can come later. No custom keys yet.
- **GitHub login required to create anything. File uploads admin-only.** Admin identified by numeric GitHub user ID (usernames can change).
- **Files on local disk** for now. Object storage (S3/R2) maybe later.
- **No OpenSpec.** CLAUDE.md + this log + plan-mode specs in `docs/specs/` when worth keeping.
- **npm scripts are the source of truth; the Makefile only wraps them.** npm runs `postinstall` (`nuxt prepare`) automatically, and tooling (Docker, CI, editors) expects `npm run`.
