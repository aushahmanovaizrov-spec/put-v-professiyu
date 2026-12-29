FROM node:22-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=build --chown=node:node /app ./
USER node
EXPOSE 3000
# Сначала обновляется схема базы, затем запускается приложение
CMD ["sh", "-c", "node_modules/.bin/tsx scripts/migrate.ts && exec node node_modules/next/dist/bin/next start -p 3000 -H 0.0.0.0"]
