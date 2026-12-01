# Decisions

Short log of decisions and why. Newest first.

## 2026-12-01

- **Preview environment renamed to staging.** It runs on infra's `oci-staging` server, which already calls this environment "staging" for other apps. Hosts: `ephemeral.staging.afonso.dev`, `staging.fns.fyi`, `ephemeralusercontent.staging.demori.xyz`. The GitHub Environment and the Deploy workflow option are `staging` too.
- **Deploy script lives in infra** (`bin/deploy-ephemeral-web.sh`) and recreates only this service, waiting for a healthcheck and rolling back to the previous tag if it fails. The deploy key sits on the infra owner's account (`ops`) instead of a dedicated user: the `docker` group is root-equivalent anyway, so the forced command is the real boundary, and the script has to write infra's `.env`.
- **Dependabot runs monthly, with grouped updates.** GitHub Actions bumps arrive as one PR. npm minor and patch bumps arrive as one PR, and each npm major bump gets its own PR so a breaking change can be reviewed alone. Monthly keeps the noise low. Security fixes don't wait for the schedule.

## 2026-11-30

- **Branches: feature → `develop` → `main`.** Hotfixes branch off `main` and are merged back into `develop`. `main` and `develop` require a PR and a passing `check`. Zero approvals, since it's a solo project.
- **Checks on every push; builds and deploys are manual.** No auto-deploy for now. Every push gets feedback, and deploying stays a deliberate step.
- **Checks: eslint, prettier, `nuxt typecheck`, build.** Adds `vue-tsc` as a dev dependency, because `nuxt typecheck` needs it.
- **Images built on a native arm64 runner** (`ubuntu-24.04-arm`, free for public repos). The VPSes are ARM. No QEMU emulation, so builds are faster.
- **Immutable tags `<branch-slug>-<sha7>`, no `latest`.** A tag is one commit, so deploys are reproducible and rollback means deploying an older tag.
- **Public GHCR package.** The repo is public anyway, and the VPSes pull without holding any registry credentials.
- **Deploy over SSH with a forced command.** Each environment has its own key, and that key can only run the infra project's deploy script with a tag argument. The script owns the compose and env files. This repo doesn't ship VPS files.
- **Production accepts only `main-*` images and needs approval** (GitHub Environment with a required reviewer, limited to `main`). Preview accepts any branch's image.

## 2026-11-29

- **SQLite on a single Node server.** One VPS, small project; no database server needed.
- **Drizzle ORM + better-sqlite3.** Typed schema and migrations via drizzle-kit; better-sqlite3 ships prebuilt linux-arm64 binaries.
- **nuxt-auth-utils for GitHub OAuth.** Sealed cookie sessions, no sessions table.
- **Hosting: Docker Compose on Oracle Cloud VPSes, behind nginx.** _(Corrected 2026-11-30: preview and production are on separate VPSes.)_ One VPS per environment, all running the same image, each with its own `/data` volume. nginx is already on the VPS, so it's the reverse proxy. It must forward the original `Host` header, since the app routes by host.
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
