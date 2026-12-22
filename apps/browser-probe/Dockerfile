# syntax=docker/dockerfile:1

FROM mcr.microsoft.com/playwright:v1.50.0-noble AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV BROWSER_PROBE_PORT=4100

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

RUN npm install -g npm@12 \
  && npm ci --workspace=@apiwatch/browser-probe --workspace=@apiwatch/shared --workspace=@apiwatch/ssrf-guard --include-workspace-root --omit=dev --ignore-scripts

COPY packages/shared ./packages/shared
COPY packages/ssrf-guard ./packages/ssrf-guard
COPY apps/browser-probe ./apps/browser-probe

RUN ./node_modules/.bin/playwright install chromium \
  && chown -R pwuser:pwuser /app /ms-playwright

# Run strictly as non-root user with no database or Redis access
USER pwuser
EXPOSE 4100

HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.BROWSER_PROBE_PORT || 4100) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "apps/browser-probe/src/server.js"]
