FROM node:22-alpine AS builder

WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install
COPY . .
RUN npm run build

FROM node:22-alpine

WORKDIR /app

ENV NODE_ENV=production \
    PORT=8080 \
    DATA_DIR=/data

# Mount a Railway Volume at /data to persist SQLite user accounts & encrypted device vaults
RUN mkdir -p /data

COPY --from=builder /app/dist ./dist
COPY server.mjs ./server.mjs
COPY package.json ./package.json

EXPOSE 8080

CMD ["node", "server.mjs"]
