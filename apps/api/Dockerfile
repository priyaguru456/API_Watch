# syntax=docker/dockerfile:1

FROM node:26-alpine AS deps
WORKDIR /app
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
RUN npm ci --workspace=@apiwatch/api --workspace=@apiwatch/worker --workspace=@apiwatch/ingest --workspace=@apiwatch/db --workspace=@apiwatch/shared --workspace=@apiwatch/evidence --workspace=@apiwatch/ssrf-guard --workspace=@apiwatch/vault --include-workspace-root --omit=dev --ignore-scripts

FROM node:26-alpine AS prisma-gen
WORKDIR /app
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
COPY packages/db/prisma/schema.prisma ./packages/db/prisma/schema.prisma
RUN npm ci --workspace=@apiwatch/db --include-workspace-root --ignore-scripts \
  && ./node_modules/.bin/prisma generate --schema packages/db/prisma/schema.prisma

FROM node:26-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=5000

COPY --from=deps /app/node_modules ./node_modules
COPY --from=prisma-gen /app/node_modules/.prisma ./node_modules/.prisma
COPY package.json ./
COPY packages/db ./packages/db
COPY packages/shared ./packages/shared
COPY packages/evidence ./packages/evidence
COPY packages/ssrf-guard ./packages/ssrf-guard
COPY packages/vault ./packages/vault
COPY apps/api ./apps/api
COPY apps/worker/src ./apps/worker/src
COPY apps/ingest/src ./apps/ingest/src

USER node
EXPOSE 5000

HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 5000) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "apps/api/src/server.js"]
