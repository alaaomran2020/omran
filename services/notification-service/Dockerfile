FROM node:22-alpine

WORKDIR /app

COPY package.json tsconfig.json ./
RUN npm install --omit=dev || true
COPY src ./src
RUN npm run build || true

ENV NODE_ENV=production
USER node
HEALTHCHECK --interval=30s --timeout=5s \
  CMD node -e "fetch('http://localhost:8080/health').catch(()=>process.exit(1))" || exit 1

CMD ["node", "dist/main.js"]
