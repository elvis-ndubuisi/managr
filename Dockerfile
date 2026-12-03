FROM oven/bun:1.4.4 AS bun

FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --ignore-scripts
COPY src ./src
COPY static ./static
COPY tsconfig.json vite.config.ts ./
RUN DATABASE_URL=postgres://unused:unused@127.0.0.1:1/unused \
    ORIGIN=http://localhost:8080 \
    BETTER_AUTH_SECRET=local-build-placeholder-unused-at-runtime \
    bun run build

FROM build AS migrations
COPY drizzle ./drizzle
COPY drizzle.config.ts ./
USER node
CMD ["bun", "run", "db:migrate"]

FROM node:24-bookworm-slim AS app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080
WORKDIR /app
COPY --from=build /app/build ./build
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/node_modules/ws ./node_modules/ws
COPY server.js ./server.js
USER node
EXPOSE 8080
CMD ["node", "server.js"]
