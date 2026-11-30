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

The `Makefile` wraps the same scripts (`make dev`, `make lint`, ...).

## Docs

- [docs/deployment.md](docs/deployment.md): branches, CI, building images, deploying
- [docs/decisions.md](docs/decisions.md): decision log
- [CLAUDE.md](CLAUDE.md): project rules and conventions

## License

See [LICENSE](LICENSE).
