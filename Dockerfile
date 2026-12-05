# Multi-stage Dockerfile for Searchy (Node 22 + React + PGlite + Gemini Embedding)
# Optimized for Oracle Cloud Always Free (x86_64 & ARM64) and low-RAM VMs

# Stage 1: Build
FROM node:22-slim AS builder
WORKDIR /app

ENV NODE_OPTIONS="--max-old-space-size=512"

COPY package.json ./
RUN npm install --legacy-peer-deps --no-audit --no-fund --maxsockets=3

COPY . .
RUN npm run build \
 && npx --no-install esbuild server.ts --bundle --platform=node --format=esm --packages=external --outfile=dist-server/server.mjs \
 && npm prune --omit=dev --legacy-peer-deps

# Stage 2: Production Runner
FROM node:22-slim AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/dist-server ./dist-server
COPY --from=builder /app/src/assets ./src/assets
COPY --from=builder /app/public ./public

RUN mkdir -p /app/data/searchy-pg /app/uploads \
 && chown -R node:node /app/data /app/uploads

USER node

EXPOSE 3000

CMD ["node", "--max-old-space-size=256", "dist-server/server.mjs"]
