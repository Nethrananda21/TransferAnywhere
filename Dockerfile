# syntax=docker/dockerfile:1.7
FROM node:22.23.2-alpine AS build
ARG PUBLIC_URL=https://allfilego.com
ENV PUBLIC_URL=$PUBLIC_URL
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable
WORKDIR /workspace

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json eslint.config.js ./
COPY apps/server/package.json apps/server/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/protocol/package.json packages/protocol/package.json
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile

COPY apps apps
COPY packages packages
RUN pnpm build \
    && pnpm --filter @transfer/server --prod deploy --legacy /runtime-server

FROM node:22.23.2-alpine AS app-runtime
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000
ENV STATIC_DIR=/app/web
WORKDIR /app
RUN addgroup -S transfer && adduser -S transfer -G transfer
COPY --from=build --chown=transfer:transfer /runtime-server/node_modules ./node_modules
COPY --from=build --chown=transfer:transfer /workspace/apps/server/dist ./dist
COPY --from=build --chown=transfer:transfer /workspace/apps/web/dist ./web
USER transfer
EXPOSE 3000
CMD ["node", "dist/index.js"]
