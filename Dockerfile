FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json vite.config.ts ./
COPY shared ./shared
COPY server ./server
COPY web ./web
COPY scripts/make-pgdata.mjs ./scripts/
RUN npm run build

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
USER node
EXPOSE 8080
# The in-memory database is WebAssembly. Without this flag, optimizing it takes over 1 GB for a moment, and the container is killed.
CMD ["node", "--liftoff-only", "dist/server/index.js"]
