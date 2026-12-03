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

`ghcr.io/afonsodemori/ephemeral-web:<branch-slug>-<sha7>`, e.g. `main-2f0d677`, `feature-ci-pipeline-2f0d677`. The slug is the branch name lowercased, with anything outside `a-z0-9` turned into `-`.

No `latest` or other moving tags: a tag always means one commit, so a deploy is reproducible and rollback is just deploying an older tag. The commit is also in the image labels (`org.opencontainers.image.revision`).

### Build and deploy

1. Actions → **Build image** → Run workflow → pick the branch. The run summary shows the tag.
2. Actions → **Deploy** → Run workflow → pick the environment and paste the tag.
   - `staging`: any tag.
   - `production`: only `main-*` tags. The workflow must be started from `main`, and it waits for your approval.
3. Rollback: run **Deploy** again with the previous tag.

## GitHub setup

One-time, by hand.

### GitHub OAuth apps

One OAuth app per environment, because each has its own callback URL. The app requests no scopes.

| Environment | Homepage URL                           | Authorization callback URL                         |
| ----------- | -------------------------------------- | -------------------------------------------------- |
| Dev         | `http://ephemeral.localhost:3000`      | `http://ephemeral.localhost:3000/auth/github`      |
| Staging     | `https://ephemeral.staging.afonso.dev` | `https://ephemeral.staging.afonso.dev/auth/github` |
| Production  | `https://ephemeral.afonso.dev`         | `https://ephemeral.afonso.dev/auth/github`         |

The app sends `<NUXT_PUBLIC_APP_URL>/auth/github` as the callback, so it must match the URL registered on the OAuth app. Put each app's client ID and secret in that environment's `NUXT_OAUTH_GITHUB_CLIENT_ID` and `NUXT_OAUTH_GITHUB_CLIENT_SECRET`. For dev they go in `.env`.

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

## VPS contract

The VPS side (compose service, env file, nginx, deploy script) lives in the infra project: `bin/deploy-ephemeral-web.sh`, `docker/compose/ephemeral/`, and the "Deploy ephemeral-web" runbook in its `docs/operations.md`. This repo only relies on the following.

**Deploy key.** One ed25519 key per environment, in the `authorized_keys` of the user that owns the infra checkout on that VPS (`ops`, so `DEPLOY_USER=ops`), locked to the deploy script:

```text
command="/fns/infra/bin/deploy-ephemeral-web.sh",restrict ssh-ed25519 AAAA... github-deploy-ephemeral-staging
```

`restrict` turns off port forwarding, PTY and agent forwarding. The workflow can run nothing but the script, and the tag reaches it as `$SSH_ORIGINAL_COMMAND`.

**Deploy script.** It:

1. Validates the tag against `^[a-z0-9][a-z0-9-]{0,99}-[0-9a-f]{7}$`, and on production also requires `main-*`. It doesn't trust the workflow.
2. Pulls the image, and only then saves the tag in infra's `.env`, so a failed pull changes nothing.
3. Recreates only this service and waits for its healthcheck. If it doesn't pass within 120s, it puts the previous tag back.
4. Exits non-zero on any failure, so the workflow run fails. It prints no container logs, because workflow logs are public. Check them on the server.

**Container.** The image listens on `0.0.0.0:3000` and runs as `node` (uid 1000). Mount `/data` writable by uid 1000. `NUXT_DATABASE_PATH` and `NUXT_UPLOADS_DIR` default to `/data/db.sqlite` and `/data/uploads`. Set the `NUXT_PUBLIC_*` URLs per environment. Also set per environment: `NUXT_APP_SECRET` (at least 32 chars, `openssl rand -base64 32`, different in each environment; it seals the session cookie, so changing it signs everyone out), `NUXT_OAUTH_GITHUB_CLIENT_ID`, `NUXT_OAUTH_GITHUB_CLIENT_SECRET` and `NUXT_ADMIN_GITHUB_IDS` (numeric GitHub user IDs, comma-separated). For abuse report emails (Resend): `NUXT_EMAIL_API_KEY` (a Resend API key with sending access only), `NUXT_EMAIL_FROM` (an address on a domain verified in Resend, e.g. `Ephemeral <abuse@…>`) and `NUXT_ABUSE_NOTIFY_TO` (the operator's inbox). Without the API key, reports are still stored but the email is only logged.

**nginx.** It must pass the original host and the client address:

```nginx
proxy_set_header Host $host;
proxy_set_header X-Forwarded-For $remote_addr;
```

The report form rate-limits per IP, read from the first `X-Forwarded-For` entry. Overwrite the header with `$remote_addr` instead of appending (`$proxy_add_x_forwarded_for`), or a client could pick its own first entry and get around the limit. If a CDN or tunnel sits in front of nginx, restore the real client IP first (`real_ip` module), or every request shares the proxy's address.

**Healthcheck.** infra checks `GET http://127.0.0.1:3000/robots.txt` with node's `fetch` (the image has no curl or wget). Keep that route cheap and returning 200 on any host. If you add a dedicated health route, update the healthcheck in infra.
