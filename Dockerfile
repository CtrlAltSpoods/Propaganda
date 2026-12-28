# Build the client, then keep only what the server needs to run.
FROM node:26-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run typecheck && npm test && npm run build

# The realistic maps and people: baked files from a GitHub release, pinned by
# packs.lock.json. This stage copies nothing else, and its files get a fixed
# date, so an update that leaves the packs alone does not download them again.
FROM node:26-alpine AS packs
WORKDIR /app
COPY packs.lock.json ./
COPY tools/packs.ts ./tools/
RUN node tools/packs.ts && chmod -R a+rX packs && find packs -exec touch -d '2026-01-01 00:00:00' {} +

FROM node:26-alpine
RUN apk add --no-cache su-exec tini
WORKDIR /app
ENV NODE_ENV=production PORT=3000 DATA_DIR=/data
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=packs /app/packs ./packs
COPY shared ./shared
COPY server ./server
COPY --from=build /app/dist ./dist
COPY docker/entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh && mkdir -p /data
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
ENTRYPOINT ["/sbin/tini", "--", "/entrypoint.sh"]
CMD ["node", "--import", "tsx", "server/index.ts"]
