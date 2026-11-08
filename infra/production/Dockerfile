# syntax=docker/dockerfile:1
FROM node:24.18.0-bookworm-slim AS base
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
RUN npm install --global pnpm@11.9.0

FROM base AS dependencies
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
RUN pnpm fetch --frozen-lockfile
ARG CACHE_BUST=6
COPY . .
RUN pnpm install --offline --frozen-lockfile

FROM dependencies AS packages
RUN pnpm --filter './packages/*' -r build

FROM packages AS api-build
RUN pnpm --filter @bank-scanner/api build
RUN pnpm --filter @bank-scanner/api deploy --legacy --prod /api-runtime

FROM node:24.18.0-bookworm-slim AS api
ENV NODE_ENV=production
ENV SOURCE_BROWSER_EXECUTABLE=/usr/bin/chromium
WORKDIR /app
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates chromium tesseract-ocr tesseract-ocr-rus tesseract-ocr-eng \
    && rm -rf /var/lib/apt/lists/*
COPY --from=api-build --chown=node:node /api-runtime/ ./
USER node
RUN node dist/ai-rate-auditor/verify-source-certificates.js
EXPOSE 4000
CMD ["node", "dist/main.js"]

# Migrations and administrator bootstrap run explicitly, never on every API start.
FROM packages AS tools
ENV NODE_ENV=production
USER node
CMD ["pnpm", "db:migrate"]

FROM packages AS web-build
ENV NEXT_PUBLIC_API_BASE_URL=/api/v1
ENV NEXT_PUBLIC_SITE_URL=https://procentplus.ru
ENV API_INTERNAL_URL=http://127.0.0.1:9/api/v1
ENV NODE_OPTIONS=--max-old-space-size=2048
RUN pnpm --filter @bank-scanner/web build

FROM node:24.18.0-bookworm-slim AS web
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
WORKDIR /app
COPY --from=web-build --chown=node:node /app/apps/web/.next/standalone/ ./
COPY --from=web-build --chown=node:node /app/apps/web/public/ ./apps/web/public/
COPY --from=web-build --chown=node:node /app/apps/web/.next/static/ ./apps/web/.next/static/
COPY --from=web-build --chown=node:node /app/docs/legal/ ./docs/legal/
WORKDIR /app/apps/web
USER node
EXPOSE 3000
CMD ["node", "server.js"]

FROM packages AS crm-build
ENV NEXT_PUBLIC_API_BASE_URL=/api/v1
ENV NEXT_PUBLIC_SITE_URL=https://procentplus.ru
ENV API_INTERNAL_URL=http://127.0.0.1:9/api/v1
ENV NODE_OPTIONS=--max-old-space-size=2048
RUN pnpm --filter @bank-scanner/crm build

FROM node:24.18.0-bookworm-slim AS crm
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3001
WORKDIR /app
COPY --from=crm-build --chown=node:node /app/apps/crm/.next/standalone/ ./
COPY --from=crm-build --chown=node:node /app/apps/crm/public/ ./apps/crm/public/
COPY --from=crm-build --chown=node:node /app/apps/crm/.next/static/ ./apps/crm/.next/static/
WORKDIR /app/apps/crm
USER node
EXPOSE 3001
CMD ["node", "server.js"]
