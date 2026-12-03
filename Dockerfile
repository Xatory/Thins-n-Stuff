# syntax=docker/dockerfile:1

# --- сборка: server (tsc) + ui (vite build) ---
FROM node:24-slim AS build
WORKDIR /app

COPY package.json package-lock.json ./
COPY server/package.json server/package.json
COPY ui/package.json ui/package.json
RUN npm ci

COPY server server
COPY ui ui
RUN npm run build

# --- рантайм: прод-зависимости + собранные артефакты ---
FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production

# openssl нужен скрипту npm run cert (сертификат HTTPS); в node:slim его нет
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
COPY server/package.json server/package.json
COPY ui/package.json ui/package.json
RUN npm ci --omit=dev

# структура каталогов важна: server ищет ui/dist на два уровня выше себя
COPY --from=build /app/server/dist server/dist
COPY --from=build /app/ui/dist ui/dist
COPY scripts/backup.mjs scripts/cert.mjs scripts/

ENV PORT=3000 \
    DATA_DIR=/data
EXPOSE 3000
CMD ["node", "server/dist/index.js"]
