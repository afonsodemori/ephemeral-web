# Branches, CI and deployment

Nothing deploys automatically. Checks run on every push. Building an image and deploying it are separate manual steps.

## Branches

- `main`: what runs (or can run) in production. Only images built from `main` can go to production.
- `develop`: integration branch.
- Feature branches (`feature/<name>`, `fix/<name>`, ...): branch off `develop`, PR back into `develop`.
- Release: PR `develop` → `main`.
- Hotfix: branch off `main`, PR into `main`, then merge `main` back into `develop`.

`main` and `develop` are protected by a ruleset (see [GitHub setup](#github-setup)): changes go through a PR, `check` must pass, no force-push, no deletion.

### Merging PRs

| PR                                             | Merge type                           |
| ---------------------------------------------- | ------------------------------------ |
| Feature, fix, chore, docs → `develop`          | Squash (`gh pr merge --squash`)      |
| Hotfix → `main`                                | Squash                               |
| Release `develop` → `main`, `main` → `develop` | Merge commit (`gh pr merge --merge`) |

Squash gives one commit per issue on `develop`, which is easy to read and revert. Between the two long-lived branches, always use a merge commit: a squash creates a commit on the target that the other branch doesn't have, so the branches diverge and the next release PR shows already-released changes again and can conflict.

## Workflows

| Workflow                                                      | Trigger                   | What it does                                                                                |
| ------------------------------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------- |
| **CI** ([ci.yml](../.github/workflows/ci.yml))                | every push                | `npm ci`, `lint`, `format:check`, `typecheck`, `test`, `build`. Job name `check`.           |
| **Build image** ([image.yml](../.github/workflows/image.yml)) | manual, on any branch     | Runs CI, then builds a `linux/arm64` image on a native ARM runner and pushes it to GHCR.    |
| **Deploy** ([deploy.yml](../.github/workflows/deploy.yml))    | manual: environment + tag | Validates the tag, checks the image exists, SSHes into that environment's VPS to deploy it. |

### Image tags

`ghcr.io/afonsodemori/ephemeral-web:<branch-slug>-<sha7>`, e.g. `main-2f0d677`, `feature-ci-pipeline-2f0d677`. The slug is the branch name lowercased, with each run of characters outside `a-z0-9` turned into one `-`, leading and trailing `-` trimmed, and at most 100 characters.

No `latest` or other moving tags: a tag always means one commit, so a deploy is reproducible and rollback is just deploying an older tag. The commit is also in the image labels (`org.opencontainers.image.revision`). The image reports its tag and build time as `version` and `built_at` in `/health.json`.

### Build and deploy

1. Actions → **Build image** → Run workflow → pick the branch. The run summary shows the tag.
2. Actions → **Deploy** → Run workflow → pick the environment and paste the tag.
   - `staging`: any tag.
   - `production`: only `main-<sha7>` tags. The workflow must be started from `main`, and it waits for your approval.
3. Rollback: run **Deploy** again with the previous tag.

## GitHub setup

One-time, by hand.

### Google OAuth clients

Sign-in uses Google (scopes `openid` and `profile`: no email). Set it up once in the Google Cloud Console, in one project for the app:

1. **OAuth consent screen** (Google Auth Platform → Branding / Audience / Data access):
   - User type **External**. App name "Ephemeral", a support email, the logo if you want it shown.
   - App home page `https://ephemeral.afonso.dev`, privacy policy `https://ephemeral.afonso.dev/privacy`, terms of service `https://ephemeral.afonso.dev/terms`. Authorized domain `afonso.dev`.
   - Scopes: `openid` and `.../auth/userinfo.profile` only. Both are non-sensitive, so no Google security review is needed.
   - **Publish the app** (Audience → Publish app, status "In production"). While it is in "Testing", only the listed test users can sign in.
2. **One OAuth client per environment** (Clients → Create client → Web application), so each environment has its own secret:

| Environment | Authorized JavaScript origin           | Authorized redirect URI                            |
| ----------- | -------------------------------------- | -------------------------------------------------- |
| Dev         | `http://localhost:3000`                | `http://localhost:3000/auth/google`                |
| Staging     | `https://ephemeral.staging.afonso.dev` | `https://ephemeral.staging.afonso.dev/auth/google` |
| Production  | `https://ephemeral.afonso.dev`         | `https://ephemeral.afonso.dev/auth/google`         |

The app sends `<NUXT_PUBLIC_APP_URL>/auth/google` as the redirect URI, so it must match the one registered on the client. Google allows plain HTTP only for `localhost`, which is why the dev app host is `localhost:3000` (not a `*.localhost` subdomain). Put each client's ID and secret in that environment's `NUXT_OAUTH_GOOGLE_CLIENT_ID` and `NUXT_OAUTH_GOOGLE_CLIENT_SECRET`. For dev they go in `.env`.

### Environments

Settings → Environments:

- `staging`: no protection rules.
- `production`: required reviewer = you. Deployment branches and tags = selected, `main` only.

Secrets in each environment (each environment points at its own VPS):

| Secret               | Value                                                                                 |
| -------------------- | ------------------------------------------------------------------------------------- |
| `DEPLOY_HOST`        | VPS hostname or IP                                                                    |
| `DEPLOY_PORT`        | SSH port (optional, default 22)                                                       |
| `DEPLOY_USER`        | Deploy user on the VPS                                                                |
| `DEPLOY_SSH_KEY`     | Private key, ed25519, one per environment, used for nothing else                      |
| `DEPLOY_KNOWN_HOSTS` | Output of `ssh-keyscan -t ed25519 <host>`, checked against the server's real host key |

### Package visibility

GHCR creates the package on the first **Build image** run. If it's private, set it to public (package settings → Change visibility). The VPSes then pull without logging in.

### Branch ruleset

Applies to `main` and `develop`:

```bash
gh api repos/afonsodemori/ephemeral-web/rulesets -X POST --input - <<'EOF'
{
  "name": "protected branches",
  "target": "branch",
  "enforcement": "active",
  "conditions": { "ref_name": { "include": ["refs/heads/main", "refs/heads/develop"], "exclude": [] } },
  "rules": [
    { "type": "deletion" },
    { "type": "non_fast_forward" },
    {
      "type": "pull_request",
      "parameters": {
        "required_approving_review_count": 0,
        "dismiss_stale_reviews_on_push": false,
        "require_code_owner_review": false,
        "require_last_push_approval": false,
        "required_review_thread_resolution": false
      }
    },
    {
      "type": "required_status_checks",
      "parameters": {
        "strict_required_status_checks_policy": false,
        "required_status_checks": [{ "context": "check", "integration_id": 15368 }]
      }
    }
  ]
}
EOF
```

`integration_id` 15368 is GitHub Actions, so only Actions can satisfy `check`. Zero required approvals, because it's a solo project: the PR is there for the checks and the record.

## Server requirements

The server side (container, environment variables, reverse proxy, deploy script) is managed outside this repo. This section is what the app and its workflows need from it.

**Deploy key.** One ed25519 key per environment, authorized for `DEPLOY_USER` on that environment's server and locked to the deploy script with a forced command:

```text
command="<path to the deploy script>",restrict ssh-ed25519 AAAA... github-deploy-ephemeral-staging
```

`restrict` turns off port forwarding, PTY and agent forwarding. The workflow can run nothing but the script. It sends only the tag, which reaches the script as `$SSH_ORIGINAL_COMMAND`.

**Deploy script.** It must:

1. Validate the tag against `^[a-z0-9][a-z0-9-]{0,99}-[0-9a-f]{7}$`, and on production require exactly `main-<sha7>` (`^main-[0-9a-f]{7}$`). It must not trust the workflow.
2. Pull the image before switching to it, so a failed pull changes nothing.
3. Recreate only this service and wait for its healthcheck. If the healthcheck doesn't pass within 120s, put the previous tag back.
4. Exit non-zero on any failure, so the workflow run fails. Print no container logs, because workflow logs are public.

**Container.** The image listens on `0.0.0.0:3000` and runs as `node` (uid 1000). Mount `/data` writable by uid 1000. `NUXT_DATABASE_PATH` and `NUXT_UPLOADS_DIR` default to `/data/db.sqlite` and `/data/uploads`. Set the `NUXT_PUBLIC_*` URLs per environment, and `NUXT_ENVIRONMENT` (`staging` or `production`, reported by `/health.json`). Also set per environment: `NUXT_APP_SECRET` (at least 32 chars, `openssl rand -base64 32`, different in each environment; it seals the session cookie, so changing it signs everyone out), `NUXT_OAUTH_GOOGLE_CLIENT_ID`, `NUXT_OAUTH_GOOGLE_CLIENT_SECRET` and `NUXT_ADMIN_USERS` (comma-separated `provider:id` entries such as `google:110248495921238986420`; see [operations.md](operations.md#admins)). For abuse report emails (Resend): `NUXT_EMAIL_API_KEY` (a Resend API key with sending access only), `NUXT_EMAIL_FROM` (an address on a domain verified in Resend, e.g. `Ephemeral <abuse@…>`) and `NUXT_ABUSE_NOTIFY_TO` (the operator's inbox). Without the API key, reports are still stored but the email is only logged. Optional: `NUXT_UPLOAD_CHUNK_BYTES` (the upload chunk size, default 10 MiB; see the reverse proxy below) and `NUXT_UPLOADS_MIN_FREE_BYTES` (below). The image sets `NUXT_MIGRATIONS_DIR` (the folder of the migrations applied at startup), `NUXT_BUILD_VERSION` and `NUXT_BUILD_TIME` itself: they need no per-environment value.

**Uploads.** Files are stored in `NUXT_UPLOADS_DIR`, on the same `/data` disk as the database. A create that would leave less free space than `NUXT_UPLOADS_MIN_FREE_BYTES` (default 2 GiB, in bytes) is refused with 507, so uploads can't fill the disk under SQLite. Backups should include the uploads folder.

**Video transcoding.** The image includes ffmpeg (Debian's package), which grows it by a few hundred MB. Every uploaded video gets a poster next to the original, and a transcoded MP4 unless the original already plays in every browser, written by one job at a time inside the app's process, under `nice` and with 2 threads. Expect minutes of CPU per phone video on ARM cores (a long HEVC clip takes longest), and up to about twice the disk space per video. Each job logs a `[video] …` line without key or file name ([specs/files.md](specs/files.md#transcoding)), so the container logs show how fast jobs run. The server needs no setting for it, but should have a couple of cores to spare so the app stays responsive while a job runs.

**Reverse proxy.** It must pass the original host, and the visitor's address in `X-Real-IP`, overwriting whatever the client sent:

```nginx
proxy_set_header Host $host;
proxy_set_header X-Real-IP $remote_addr;
```

On the user-content host, the proxy must pass `Range` and `If-Range` to the app and return its 206 and 416 answers unchanged (nginx does both by default, as long as it doesn't cache or compress them). Browsers seek in videos with Range requests, and Safari won't play a video without them (see [specs/files.md](specs/files.md#range-requests)). Production's user-content host has no CDN in front of it, so video bandwidth comes from the server itself.

On the app host, `client_max_body_size` must be at least `16m`: files arrive in chunks of at most 10 MiB (`NUXT_UPLOAD_CHUNK_BYTES`), so the limit only needs to sit a little above the chunk size, whatever the file's size (see [specs/files.md](specs/files.md#upload-protocol)). Raise it with the chunk size if that ever changes. Timeouts must allow a chunk to arrive over a slow connection, and the read timeout must also allow the last chunk's metadata strip: an ffmpeg remux of the whole file, which can take tens of seconds for a large video on a slow disk ([specs/files.md](specs/files.md#stripping)). If the proxy cuts that request off, the page retries and the empty last chunk finishes the upload again.

On staging, the user-content host is behind Zero Trust, and the app host embeds it cross-site (`<img>`, `<video>`), where Zero Trust's access cookie (SameSite=Lax) isn't sent. Its access policy likely needs SameSite=None or a bypass. Not yet checked.

The report form and the password unlock rate-limit per IP, read from `X-Real-IP`. `X-Forwarded-For` isn't used: proxies append to it, so its first entry is whatever the client sent. If a CDN sits in front of the proxy, the proxy must first restore the visitor's IP from the CDN's header, trusting it only from the CDN's address ranges. Otherwise every visitor shares the CDN's few addresses. For Cloudflare with nginx, that means `real_ip_header CF-Connecting-IP;` plus one `set_real_ip_from` per range in <https://www.cloudflare.com/ips/>.

**Healthcheck.** Recommended: `GET http://127.0.0.1:3000/health.json` with node's `fetch` (the image has no curl or wget), healthy on 200. It answers on any host, and it returns 503 when the database can't be queried. A server that still checks `/robots.txt` keeps working, but it should switch to `/health.json`.
