# syntax=docker/dockerfile:1
# the result is plain JavaScript, so it is built once for all platforms
FROM --platform=$BUILDPLATFORM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:24-alpine
# issues the certificate for the built-in HTTPS
RUN apk add --no-cache openssl
WORKDIR /app
ENV NODE_ENV=production PORT=8080 DATA_DIR=/data DROP_ROOT=1
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/client/dist ./client/dist
COPY --from=build /app/server ./server
COPY --from=build /app/shared ./shared
COPY --from=build /app/package.json ./
RUN mkdir -p /data && chown node:node /data
VOLUME /data
EXPOSE 8080
# starts as root only to take over a mounted data folder, then continues as "node" (server/privileges.js)
HEALTHCHECK --interval=30s --timeout=4s --start-period=10s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "--disable-warning=ExperimentalWarning", "server/index.js"]
