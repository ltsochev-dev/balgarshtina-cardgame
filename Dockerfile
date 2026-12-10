# syntax=docker/dockerfile:1

FROM node:24-slim AS build
WORKDIR /repo
RUN corepack enable
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/game-core/package.json packages/game-core/
COPY packages/protocol/package.json packages/protocol/
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store pnpm install --frozen-lockfile
COPY . .
RUN pnpm build
# Workspace packages are bundled into dist/index.js, so the image only needs the server's npm dependencies.
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
    pnpm deploy --legacy --filter @balgarshtina/server --prod /out \
 && rm -rf /out/dist /out/src /out/*.config.ts /out/tsconfig.json \
 && cp -r apps/server/dist /out/dist \
 && cp -r apps/web/dist /out/web

FROM node:24-slim
# pnpm build bundled the admin's custom components into dist/.adminjs; AdminJS serves that file
# instead of running rollup when the pod starts.
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    WEB_DIST_DIR=/app/web \
    ADMIN_JS_SKIP_BUNDLE=true \
    ADMIN_JS_TMP_DIR=/app/dist/.adminjs
WORKDIR /app
COPY --from=build --chown=node:node /out ./
USER node
EXPOSE 3000
CMD ["node", "dist/index.js"]
