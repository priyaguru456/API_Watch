# syntax=docker/dockerfile:1

FROM node:26-alpine AS builder
WORKDIR /app
ARG VITE_API_BASE_URL=/api/v1
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}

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
RUN npm ci --workspace=@apiwatch/web --workspace=@apiwatch/shared --include-workspace-root --ignore-scripts

COPY packages/shared ./packages/shared
COPY apps/web ./apps/web
RUN npm --workspace=@apiwatch/web run build

FROM nginxinc/nginx-unprivileged:1.27.4-alpine AS runner
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/apps/web/dist /usr/share/nginx/html

USER 101
EXPOSE 8080

HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/health >/dev/null || exit 1
