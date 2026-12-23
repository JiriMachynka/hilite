FROM node:26-slim AS build
COPY --from=oven/bun:1.4.1 /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /app
COPY . .
RUN bun install --frozen-lockfile
RUN bun run build
ARG SITE_URL=https://hilite.dev
ARG PUBLIC_UMAMI_WEBSITE_ID
RUN SITE_URL=$SITE_URL bun run docs

FROM caddy:2-alpine
COPY apps/docs/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/apps/docs/dist /srv
EXPOSE 80
