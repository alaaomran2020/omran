FROM node:22-alpine

WORKDIR /app

COPY package.json tsconfig.json ./
RUN npm install --omit=dev || true
COPY src ./src
RUN npm run build || true

ENV NODE_ENV=production
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO- http://localhost:8080/api/health || exit 1

CMD ["node", "dist/main.js"]
