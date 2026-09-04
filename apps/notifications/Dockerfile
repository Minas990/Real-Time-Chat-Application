FROM node:24-alpine AS builder
WORKDIR /app

COPY package*.json ./
COPY nest-cli.json tsconfig*.json eslint.config.mjs ./
COPY apps ./apps
COPY libs ./libs

RUN npm ci
RUN npx nest build notifications

FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV port=3000

COPY package*.json ./
RUN npm ci --omit=dev

COPY --from=builder /app/dist ./dist

CMD ["node", "dist/apps/notifications/main"]