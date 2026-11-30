# Branches, CI and deployment

Nothing deploys automatically. Checks run on every push. Building an image and deploying it are separate manual steps.

## Branches

- `main`: what runs (or can run) in production. Only images built from `main` can go to production.
- `develop`: integration branch.
- Feature branches (`feature/<name>`, `fix/<name>`, ...): branch off `develop`, PR back into `develop`.
- Release: PR `develop` → `main` (merge commit, so the two don't diverge).
- Hotfix: branch off `main`, PR into `main`, then merge `main` back into `develop`.

`main` and `develop` are protected by a ruleset (see [GitHub setup](#github-setup)): changes go through a PR, `check` must pass, no force-push, no deletion.

## Workflows

| Workflow                                                      | Trigger                   | What it does                                                                                |
| ------------------------------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------- |
| **CI** ([ci.yml](../.github/workflows/ci.yml))                | every push                | `npm ci`, `lint`, `format:check`, `typecheck`, `build`. Job name `check`.                   |
| **Build image** ([image.yml](../.github/workflows/image.yml)) | manual, on any branch     | Runs CI, then builds a `linux/arm64` image on a native ARM runner and pushes it to GHCR.    |
| **Deploy** ([deploy.yml](../.github/workflows/deploy.yml))    | manual: environment + tag | Validates the tag, checks the image exists, SSHes into that environment's VPS to deploy it. |

### Image tags

`ghcr.io/afonsodemori/ephemeral-web:<branch-slug>-<sha7>`, e.g. `main-2f0d677`, `feature-ci-pipeline-2f0d677`. The slug is the branch name lowercased, with anything outside `a-z0-9` turned into `-`.

No `latest` or other moving tags: a tag always means one commit, so a deploy is reproducible and rollback is just deploying an older tag. The commit is also in the image labels (`org.opencontainers.image.revision`).

### Build and deploy

1. Actions → **Build image** → Run workflow → pick the branch. The run summary shows the tag.
2. Actions → **Deploy** → Run workflow → pick the environment and paste the tag.
   - `preview`: any tag.
   - `production`: only `main-*` tags. The workflow must be started from `main`, and it waits for your approval.
3. Rollback: run **Deploy** again with the previous tag.

## GitHub setup

One-time, by hand.

### Environments

Settings → Environments:

- `preview`: no protection rules.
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

The VPS side (compose file, env file, deploy script, nginx) lives in the infra project. This repo only relies on the following.

**Deploy user.** A dedicated user, e.g. `deploy`, in the `docker` group. Its `authorized_keys` holds only the environment's deploy key, locked to the deploy script:

```text
command="/opt/ephemeral/deploy.sh",restrict ssh-ed25519 AAAA... github-deploy-preview
```

`restrict` turns off port forwarding, PTY and agent forwarding. The workflow can run nothing but the script, and the tag reaches it as `$SSH_ORIGINAL_COMMAND`.

**Deploy script.** It must:

1. Validate `$SSH_ORIGINAL_COMMAND` against `^[a-z0-9][a-z0-9-]*-[0-9a-f]{7}$`, and on production also require `main-*`. It doesn't trust the workflow.
2. Pull the image, and only then save the tag in the env file, so a failed pull leaves the env file as it was.
3. `docker compose up -d`.
4. Exit non-zero on any failure, so the workflow run fails.

Reference:

```bash
#!/usr/bin/env bash
set -euo pipefail
cd /opt/ephemeral

tag="${SSH_ORIGINAL_COMMAND:-}"
[[ "$tag" =~ ^[a-z0-9][a-z0-9-]*-[0-9a-f]{7}$ ]] || { echo "invalid tag: $tag" >&2; exit 1; }
# production only:
# [[ "$tag" == main-* ]] || { echo "production only accepts main-* tags" >&2; exit 1; }

IMAGE_TAG="$tag" docker compose pull
if grep -q '^IMAGE_TAG=' .env; then sed -i "s/^IMAGE_TAG=.*/IMAGE_TAG=$tag/" .env; else echo "IMAGE_TAG=$tag" >> .env; fi
docker compose up -d
docker image prune -f
```

with the compose service using `image: ghcr.io/afonsodemori/ephemeral-web:${IMAGE_TAG}`.

**Container.** The image listens on `0.0.0.0:3000` and runs as `node` (uid 1000). Mount `/data` writable by uid 1000. `NUXT_DATABASE_PATH` and `NUXT_UPLOADS_DIR` default to `/data/db.sqlite` and `/data/uploads`. Set the `NUXT_PUBLIC_*` URLs per environment. nginx must pass `proxy_set_header Host $host;`.
