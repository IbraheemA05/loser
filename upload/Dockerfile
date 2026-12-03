FROM node:22-alpine

ENV NODE_ENV=production
WORKDIR /app

RUN apk add --no-cache file gzip unzip

COPY upload/package.json upload/package-lock.json ./
RUN npm ci --omit=dev

COPY --chown=node:node upload/ ./
RUN mkdir -p /app/uploads && chown node:node /app/uploads

EXPOSE 6000
HEALTHCHECK --interval=10s --timeout=3s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:6000/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

USER node
CMD ["node", "uploadService.js"]
