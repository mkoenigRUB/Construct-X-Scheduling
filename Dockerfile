FROM node:24-bookworm-slim AS base

RUN corepack enable && corepack prepare pnpm@10.26.1 --activate
WORKDIR /workspace

FROM base AS dependencies

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY artifacts/api-server/package.json artifacts/api-server/package.json
COPY artifacts/bauablaufplan/package.json artifacts/bauablaufplan/package.json
COPY artifacts/mockup-sandbox/package.json artifacts/mockup-sandbox/package.json
COPY lib/api-client-react/package.json lib/api-client-react/package.json
COPY lib/api-spec/package.json lib/api-spec/package.json
COPY lib/api-zod/package.json lib/api-zod/package.json
COPY lib/db/package.json lib/db/package.json
COPY scripts/package.json scripts/package.json

RUN pnpm install --frozen-lockfile

FROM dependencies AS api-build

COPY . .
RUN pnpm run typecheck:libs \
  && pnpm --filter @workspace/api-server run build

FROM node:24-bookworm-slim AS api

ENV NODE_ENV=production \
    PORT=8080
WORKDIR /workspace
COPY --from=api-build /workspace /workspace

EXPOSE 8080
CMD ["pnpm", "--filter", "@workspace/api-server", "run", "start"]

FROM dependencies AS web-build

ARG VITE_CLERK_PUBLISHABLE_KEY
ARG VITE_CLERK_PROXY_URL=/api/__clerk
ENV NODE_ENV=production \
    PORT=19889 \
    BASE_PATH=/ \
    VITE_CLERK_PUBLISHABLE_KEY=${VITE_CLERK_PUBLISHABLE_KEY} \
    VITE_CLERK_PROXY_URL=${VITE_CLERK_PROXY_URL}

COPY . .
RUN test -n "$VITE_CLERK_PUBLISHABLE_KEY" \
  && pnpm --filter @workspace/bauablaufplan run build

FROM nginx:1.27-alpine AS web

COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=web-build /workspace/artifacts/bauablaufplan/dist/public /usr/share/nginx/html

EXPOSE 80
