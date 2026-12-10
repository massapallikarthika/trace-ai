# Cloud Run production container for TRACE AI
FROM node:22-slim

WORKDIR /app

# Install production & build dependencies
COPY package.json package-lock.json* ./
RUN npm ci

# Copy application source and Firebase public config
COPY . .

# Build Vite frontend bundle (including src/assets/images via copy-unbundled-src-assets)
RUN npm run build

ENV NODE_ENV=production
ENV PORT=8080

EXPOSE 8080

CMD ["node", "server.ts"]
