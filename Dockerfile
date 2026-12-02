# syntax=docker/dockerfile:1

FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
# No dependency install scripts, as in the devcontainer and CI (docs/decisions.md).
# `nuxt build` runs `nuxt prepare` itself, so skipping our postinstall is fine.
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    NUXT_DATABASE_PATH=/data/db.sqlite \
    NUXT_UPLOADS_DIR=/data/uploads \
    NUXT_MIGRATIONS_DIR=/app/migrations
COPY --from=build --chown=node:node /app/.output ./.output
# Applied at startup by server/plugins/migrations.ts.
COPY --from=build --chown=node:node /app/server/db/migrations ./migrations
USER node
EXPOSE 3000
CMD ["node", ".output/server/index.mjs"]
