FROM node:24-bookworm-slim AS frontend
ENV NEXT_TELEMETRY_DISABLED=1
COPY frontend/ /build/
RUN --mount=type=secret,id=ca,target=/tmp/ca.pem set -e; \
    if [ -f /tmp/ca.pem ]; then export NODE_EXTRA_CA_CERTS=/tmp/ca.pem; fi; \
    cd /build; npm ci --no-audit --no-fund; \
    echo "module.exports = {output:'standalone'}" > next.config.js; \
    npm run build; mv .next/standalone /web; mv .next/static /web/.next/static; \
    rm -rf /build/node_modules /root/.npm

FROM python:3.12-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 NEXT_TELEMETRY_DISABLED=1 NODE_ENV=production PORT=3000
COPY --chmod=755 . /app/
RUN --mount=type=bind,from=ghcr.io/astral-sh/uv:0.13.9,source=/uv,target=/usr/local/bin/uv \
    --mount=type=bind,from=frontend,target=/node \
    --mount=type=secret,id=ca,target=/tmp/ca.pem set -e; \
    if [ -f /tmp/ca.pem ]; then export SSL_CERT_FILE=/tmp/ca.pem; fi; \
    apt-get update; apt-get install -y --no-install-recommends libstdc++6 libgomp1 tzdata; \
    rm -rf /var/lib/apt/lists/*; cd /app; uv sync --frozen --no-install-project --no-cache; \
    cp /node/usr/local/bin/node /usr/local/bin/; cp -a /node/web/. /app/frontend/; chmod -R a+rX /app/frontend
EXPOSE 3000
CMD ["sh","-c","cd /app/frontend && HOSTNAME=0.0.0.0 exec node server.js"]
