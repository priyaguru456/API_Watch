# syntax=docker/dockerfile:1

FROM node:26-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
COPY apps/agent/package.json ./apps/agent/
COPY apps/api/package.json ./apps/api/
COPY apps/browser-probe/package.json ./apps/browser-probe/
COPY apps/ingest/package.json ./apps/ingest/
COPY apps/otel-demo/package.json ./apps/otel-demo/
COPY apps/status/package.json ./apps/status/
COPY apps/web/package.json ./apps/web/
COPY apps/worker/package.json ./apps/worker/
COPY packages/cli/package.json ./packages/cli/
COPY packages/client/package.json ./packages/client/
COPY packages/db/package.json ./packages/db/
COPY packages/evidence/package.json ./packages/evidence/
COPY packages/shared/package.json ./packages/shared/
COPY packages/ssrf-guard/package.json ./packages/ssrf-guard/
COPY packages/vault/package.json ./packages/vault/
RUN npm ci --workspace=@apiwatch/db --workspace=@apiwatch/shared --include-workspace-root --ignore-scripts

COPY packages/db ./packages/db
COPY packages/shared ./packages/shared
RUN ./node_modules/.bin/prisma generate --schema packages/db/prisma/schema.prisma

USER node

CMD ["node", "packages/db/src/cli.js", "deploy"]
