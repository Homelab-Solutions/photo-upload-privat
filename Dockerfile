FROM node:22-alpine

# sharp benoetigt vips zur Laufzeit
RUN apk add --no-cache vips

WORKDIR /app

# Abhaengigkeiten exakt nach package-lock.json installieren
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY src ./src
COPY public ./public

RUN mkdir -p /app/data

ENV NODE_ENV=production
ENV PORT=3005
EXPOSE 3005

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/healthz" >/dev/null || exit 1

CMD ["node", "src/server.js"]
