# syntax=docker/dockerfile:1

FROM --platform=$BUILDPLATFORM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build \
  && npx tsc -p server/tsconfig.json

FROM node:24-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
# "dependencies" in package.json is only what the server needs at run time; everything the web app
# is built from is a dev dependency. The cache mount keeps npm's downloads out of the image, and
# the removed folders are for systems this image isn't (musl, no native build) and for the tests.
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev \
  && rm -rf node_modules/@img/*linuxmusl* node_modules/@img/sharp-wasm32 node_modules/@electric-sql
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-server ./dist-server
COPY --from=build /app/server/db/migrations ./dist-server/db/migrations
COPY docker-entrypoint.sh ./docker-entrypoint.sh
RUN chmod +x ./docker-entrypoint.sh

EXPOSE 6168
ENTRYPOINT ["./docker-entrypoint.sh"]
CMD ["node", "dist-server/index.js"]

