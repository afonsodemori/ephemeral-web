# Decisions

Short log of decisions and why. Newest first.

## 2026-11-29

- **SQLite on a single Node server.** One VPS, small project; no database server needed.
- **Drizzle ORM + better-sqlite3.** Typed schema and migrations via drizzle-kit; better-sqlite3 ships prebuilt linux-arm64 binaries.
- **nuxt-auth-utils for GitHub OAuth.** Sealed cookie sessions, no sessions table.
- **Hosting: Docker Compose on an Oracle Cloud VPS, behind nginx.** Two services (preview, production) from one image, each with its own `/data` volume. nginx is already on the VPS, so it's the reverse proxy. It must forward the original `Host` header, since the app routes by host.
- **Backups live in the infra project**, with nginx and crons. This repo only keeps the DB backup-friendly: WAL mode, path from env, `/data` mounted from a host folder so a host cron can reach it.
- **Three hosts per environment** (app, short links, user content). User content lives on a separate registrable domain (`demori.xyz`) so uploaded content can never reach the app's cookies.
- **Preview behind Cloudflare Zero Trust.** Access control happens at the edge; the app doesn't gate preview itself.
- **robots.txt depends on the host.** Allowed on the app host, disallowed on short-link and user-content hosts. Served by a server route because one image serves every host and environment.
- **One key namespace** for links, pastes and files. One key generator, one expiry check, every item gets a short URL.
- **Everything expires within 7 days for now.** Schema allows `expires_at = NULL` so admin-only persistent links can come later. No custom keys yet.
- **GitHub login required to create anything. File uploads admin-only.** Admin identified by numeric GitHub user ID (usernames can change).
- **Files on local disk** for now. Object storage (S3/R2) maybe later.
- **No OpenSpec.** CLAUDE.md + this log + plan-mode specs in `docs/specs/` when worth keeping.
- **npm scripts are the source of truth; the Makefile only wraps them.** npm runs `postinstall` (`nuxt prepare`) automatically, and tooling (Docker, CI, editors) expects `npm run`.
