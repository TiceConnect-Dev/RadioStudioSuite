FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
COPY apps/server/package.json apps/server/
COPY packages/protocol/ packages/protocol/
RUN npm ci
COPY apps/server/ apps/server/
RUN npm run build -w @ticeconnect/server && npm prune --omit=dev

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app/node_modules node_modules
COPY --from=build --chown=node:node /app/packages packages
COPY --from=build --chown=node:node /app/apps/server/package.json apps/server/
COPY --from=build --chown=node:node /app/apps/server/dist apps/server/dist
COPY --from=build --chown=node:node /app/apps/server/src/schema.sql apps/server/src/schema.sql
USER node
EXPOSE 3000
CMD ["node", "apps/server/dist/main.js"]
