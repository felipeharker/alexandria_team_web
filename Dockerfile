# The gate as Cloudflare runs it, in a container: the same `npm run build` and
# `node server/gate.mjs` as anywhere else. wrangler.jsonc builds this image on
# every deploy; the settings (PORT, HUB_USERS and the others) come from the
# Worker in cloudflare/worker.js. The office tools are not in the image: the
# gate fetches them when it starts, as server/office.mjs describes.

# Builds the hub (dist/). Astro 7 needs Node 22.23.4 or later.
FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# What runs: the built hub and the gate, which needs no packages.
FROM node:24-alpine
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY server ./server
ENV NODE_ENV=production
EXPOSE 8080
CMD ["node", "server/gate.mjs"]
