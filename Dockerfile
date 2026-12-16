# Morning Dashboard: production image (Next.js standalone server).
#
#   docker build -t morning-dashboard .
#   docker compose up -d          (see docker-compose.yml and docs/SETUP.md → "Run with Docker")
#
# No secrets are baked in: every key is read at runtime from the environment (env_file in Compose).
# The two Health preferences below are the only build-time values, because Next.js inlines
# NEXT_PUBLIC_ variables into the build. They are preferences, not secrets; leave them empty unless
# you use the Health page, and build the image yourself if you set them.

ARG NODE_VERSION=24

# ---- 1. Dependencies --------------------------------------------------------
FROM node:${NODE_VERSION}-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# ---- 2. Build ---------------------------------------------------------------
FROM node:${NODE_VERSION}-bookworm-slim AS build
WORKDIR /app
ARG NEXT_PUBLIC_HEALTH_REST_DAYS=""
ARG NEXT_PUBLIC_NUTRITION_GOALS=""
ENV NEXT_PUBLIC_HEALTH_REST_DAYS=${NEXT_PUBLIC_HEALTH_REST_DAYS} \
    NEXT_PUBLIC_NUTRITION_GOALS=${NEXT_PUBLIC_NUTRITION_GOALS} \
    DASHBOARD_STANDALONE=true \
    NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# `npm run build` also runs the no-send guard (scripts/check-no-send.mjs) first. It downloads the
# Google fonts, so the builder needs internet access.
RUN npm run build

# ---- 3. Run -----------------------------------------------------------------
FROM node:${NODE_VERSION}-bookworm-slim AS run
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

# Run as the image's unprivileged `node` user. /app/.data holds the file stores (Google sign-in,
# saved keys, AI notes) when no Redis is configured; mount a volume there so they survive updates.
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
RUN mkdir -p /app/.data && chown node:node /app/.data && chmod 700 /app/.data
VOLUME ["/app/.data"]

USER node
EXPOSE 3000
HEALTHCHECK --interval=60s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/icons/todoist.svg').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
