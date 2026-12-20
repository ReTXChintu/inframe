# InFrame as one image with two parts: the API with the web app (the default
# command) and the background worker (node apps/server/dist/worker.js). GitHub
# builds it (.github/workflows/image.yml), never the server. Nothing secret goes
# in: settings are given when it starts, and the Android app and the uploads
# waiting to be stored live outside it.
FROM node:24-bookworm-slim AS base
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/server/package.json ./apps/server/
COPY apps/web/package.json ./apps/web/

FROM base AS build
RUN npm ci --no-audit --no-fund
COPY apps/server ./apps/server
COPY apps/web ./apps/web
RUN npm run build

FROM base AS packages
# npm puts a package here instead when another part wants a different version of it.
RUN npm ci --no-audit --no-fund --omit=dev --workspace apps/server && mkdir -p apps/server/node_modules

FROM node:24-bookworm-slim
ENV NODE_ENV=production RELEASES_DIR=/data/releases
WORKDIR /app
COPY --from=packages /app/node_modules ./node_modules
COPY --from=packages /app/apps/server/node_modules ./apps/server/node_modules
COPY --from=build /app/apps/server/dist ./apps/server/dist
COPY --from=build /app/apps/web/dist ./apps/web/dist
COPY apps/server/package.json ./apps/server/
CMD ["node", "apps/server/dist/index.js"]
