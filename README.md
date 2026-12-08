# ephemeral

URL shortener, expiring text pastes and file sharing. Everything expires: within 7 days for users, while admins can choose longer, or never.

Built with Nuxt 4, Nuxt UI and SQLite.

## Development

Open the repo in the devcontainer (VS Code: "Reopen in Container"). Run npm inside the container only, because `node_modules` is a Docker volume.

```bash
npm install
npm run dev   # http://localhost:3000
```

| Script                                                                | What it does                   |
| --------------------------------------------------------------------- | ------------------------------ |
| `npm run dev`                                                         | Dev server                     |
| `npm run build` / `npm run preview`                                   | Production build / run it      |
| `npm run lint`                                                        | ESLint                         |
| `npm run format` / `npm run format:check`                             | Prettier write / check         |
| `npm run typecheck`                                                   | `nuxt typecheck` (vue-tsc)     |
| `npm run test`                                                        | Vitest: unit, integration, e2e |
| `npm run test:unit` / `npm run test:integration` / `npm run test:e2e` | One Vitest project             |

The `Makefile` wraps the same scripts (`make dev`, `make lint`, ...).

## Tests

Vitest + `@nuxt/test-utils`, three projects in `test/`. `npm run test` runs in CI next to lint, format, typecheck and build.

- `test/unit`: pure logic (key generator, URL rules, `isLive`, host roles), node environment.
- `test/integration`: DB helpers against a temporary SQLite file with the real migrations, no server.
- `test/e2e`: HTTP against a real build with a temporary SQLite DB (`@nuxt/test-utils/e2e`).

A test-only login handler (`test/fixtures/server/`) is injected with `setup({ nuxtConfig: { serverHandlers: [...] } })`, so it never ships in the production image. Requests with a custom `Host` go through `test/helpers/request.ts`, a small `node:http` helper (undici's `fetch` doesn't reliably let you set `Host`).

## Docs

- Feature specs, the current state of each feature:
  - [items.md](docs/specs/items.md): links, pastes, and what every item shares (keys, expiry, passwords, limits)
  - [files.md](docs/specs/files.md): file uploads, the user-content host, video transcoding
  - [hosts.md](docs/specs/hosts.md): host routing, short-link redirects, `/health.json`
  - [accounts.md](docs/specs/accounts.md): Google sign-in, users, admins
  - [abuse.md](docs/specs/abuse.md): abuse reports
  - [i18n.md](docs/specs/i18n.md) and [i18n-style.md](docs/specs/i18n-style.md): languages, and how to write and translate messages
  - [branding.md](docs/specs/branding.md): logo, colors, icons
- [docs/deployment.md](docs/deployment.md): branches, CI, building images, deploying, server requirements
- [docs/operations.md](docs/operations.md): runbook for abuse reports (disable items, ban users)
- [docs/decisions.md](docs/decisions.md): decision log
- [CLAUDE.md](CLAUDE.md): project rules and conventions

## License

See [LICENSE](LICENSE).
