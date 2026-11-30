FROM node:22-alpine

ENV NODE_ENV=production
WORKDIR /app

COPY setting/package.json setting/package-lock.json ./
RUN npm ci --omit=dev

COPY --chown=node:node setting/ ./

EXPOSE 4000
HEALTHCHECK --interval=10s --timeout=3s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:4000/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

USER node
CMD ["node", "userSetting.js"]
