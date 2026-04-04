FROM node:20.19.2-bookworm-slim AS build

WORKDIR /app

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"

RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 python-is-python3 make g++ \
  && rm -rf /var/lib/apt/lists/*

RUN corepack enable

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY patches ./patches
COPY .erb ./.erb

RUN pnpm install --frozen-lockfile

COPY . .

RUN pnpm build:web:release

FROM node:20.19.2-bookworm-slim AS runtime

WORKDIR /app

ENV NODE_ENV="production"
ENV PORT="3000"

COPY --from=build /app/package.json ./package.json
COPY --from=build /app/node_modules ./node_modules
COPY server ./server
COPY --from=build /app/public ./public
COPY --from=build /app/release/app/dist/renderer ./release/app/dist/renderer
COPY --from=build /app/src/shared/chatbridge/approvedCatalogSnapshots.json ./src/shared/chatbridge/approvedCatalogSnapshots.json

EXPOSE 3000

CMD ["node", "server/web-server.mjs"]
