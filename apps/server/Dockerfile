FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY . .
RUN npm ci --workspace @ticeconnect/server --workspace @ticeconnect/protocol \
    && npm run build -w @ticeconnect/server \
    && npm prune --omit=dev --workspace @ticeconnect/server --workspace @ticeconnect/protocol \
    && mkdir -p /release/apps/server/src \
    && mv node_modules packages /release/ \
    && mv apps/server/package.json apps/server/dist /release/apps/server/ \
    && mv apps/server/src/schema.sql /release/apps/server/src/

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build --chown=node:node /release/ ./
USER node
EXPOSE 3000
CMD ["node", "apps/server/dist/main.js"]
