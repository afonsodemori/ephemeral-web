# ephemeral

URL shortener, expiring text pastes and file sharing. Everything expires within 7 days.

Built with Nuxt 4, Nuxt UI and SQLite.

## Development

Open the repo in the devcontainer (VS Code: "Reopen in Container"). Run npm inside the container only, because `node_modules` is a Docker volume.

```bash
npm install
npm run dev   # http://ephemeral.localhost:3000
```

| Script                                    | What it does               |
| ----------------------------------------- | -------------------------- |
| `npm run dev`                             | Dev server                 |
| `npm run build` / `npm run preview`       | Production build / run it  |
| `npm run lint`                            | ESLint                     |
| `npm run format` / `npm run format:check` | Prettier write / check     |
| `npm run typecheck`                       | `nuxt typecheck` (vue-tsc) |
| `npm run test`                            | Vitest: unit + e2e         |
| `npm run test:unit` / `npm run test:e2e`  | One Vitest project         |

The `Makefile` wraps the same scripts (`make dev`, `make lint`, ...).

Tests live in `test/`: `test/unit` (pure logic) and `test/e2e` (HTTP against a real build via `@nuxt/test-utils/e2e`). `test/helpers/request.ts` sends requests with a custom `Host` header.

## Docs

- [docs/deployment.md](docs/deployment.md): branches, CI, building images, deploying
- [docs/operations.md](docs/operations.md): runbook for abuse reports (disable items, ban users)
- [docs/decisions.md](docs/decisions.md): decision log
- [CLAUDE.md](CLAUDE.md): project rules and conventions

## License

See [LICENSE](LICENSE).
