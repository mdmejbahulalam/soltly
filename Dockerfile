# Slotly: web app + server + publisher in one container. Needs one persistent volume at /data.
FROM node:24-slim AS web
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html tsconfig.json vite.config.ts ./
COPY public ./public
COPY src ./src
# The browser app talks to the real server for channels, posts, media and analytics.
ENV VITE_REAL_CHANNELS=true VITE_REAL_POSTS=true VITE_REAL_ANALYTICS=true
RUN npm run build

FROM node:24-slim
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8787 \
    TRUST_PROXY=true \
    SLOTLY_DATA_DIR=/data \
    SLOTLY_STATIC_DIR=/app/dist
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci --include=dev
COPY server/tsconfig.json ./
COPY server/src ./src
COPY --from=web /app/dist /app/dist
RUN mkdir -p /data && chown -R node:node /data /app
USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8787)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# Behind a host's proxy (Railway, Render, Fly...) also set TRUST_PROXY=true. Never set it when the container is reachable directly.
# Run one copy only: the publisher and SQLite are not built for several instances.
CMD ["./node_modules/.bin/tsx", "src/index.ts"]
