FROM node:22-alpine AS builder
WORKDIR /app
COPY web/package.json web/package-lock.json* ./
RUN npm ci
COPY web/ .
# The commit this build came from, shown in the corner to the teacher.
ARG ASCEND_VERSION="dev"
ENV VITE_APP_VERSION=${ASCEND_VERSION}
RUN npm run build

FROM nginx:1.27-alpine
COPY docker/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY docker/web/30-base-path.sh docker/web/40-keep-assets.sh /docker-entrypoint.d/
COPY --from=builder /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=2s --timeout=2s --start-period=10s --retries=3 \
    CMD wget -qO- http://127.0.0.1/livez >/dev/null || exit 1
