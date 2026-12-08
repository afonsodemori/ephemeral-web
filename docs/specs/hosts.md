# Hosts and routing

One app serves the app, short-link and user-content hosts, routed by the `Host` header. The hosts per environment are in [CLAUDE.md](../../CLAUDE.md#hosts). Decisions and their reasons are in [decisions.md](../decisions.md).

## Host roles

`getHostRole(event)` compares the `Host` header with `runtimeConfig.public` and returns `app`, `short`, `content` or `unknown`. A Nitro middleware enforces:

- `app`: pages and `/api/*`. The API exists only here.
- `short`: `/` → 302 to the app host. `/:key` (any key matching `^[0-9A-Za-z_-]{1,32}$`) → redirect. Anything else → the branded 404 page (see Redirects).
- `content`: `GET`/`HEAD /:key` serves a file's bytes or a paste (see [files.md](files.md#user-content-host)). Anything else → plain-text 404.
- `unknown`: plain-text 404 for everything.

`/robots.txt` and `/health.json` answer on every host, including `127.0.0.1:3000`. So do the files in `public/` (icons, flags, the manifest, the OG image): Nitro serves them before the middleware runs ([branding.md](branding.md#hosts)).

`/health.json` (#52) is the recommended container healthcheck target. It returns `status` (`up`, or `down` with 503 when `SELECT 1` fails), `service` (`ephemeral-web`), `host` (the `Host` header), `role`, `env` (`NUXT_ENVIRONMENT`), `version` (image tag, `dev` outside a CI image) and `built_at` (image build time, or `null`). It is sent with `Cache-Control: no-store`.

## Redirects

- Link → `302` to the target. Paste, file or password-protected link → `302` to `<app-host>/view/:key`. Both with `Cache-Control: no-store`, so disabling a link takes effect at once.
- Unknown key → `404`. Expired, disabled, deleted or purged → `410`. The body is a small, self-contained HTML page with the message and a link back to the app, and no script (#63, `server/utils/status-page.ts`). Its look is in [branding.md](branding.md#short-host-status-pages-63), its language in [i18n.md](i18n.md#the-short-hosts-status-page).
