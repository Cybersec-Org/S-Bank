# --------------------------------------------------
# Base: wspólne środowisko Node.js i pnpm
# --------------------------------------------------
FROM node:24-bookworm-slim AS base

WORKDIR /workspace

RUN corepack enable \
    && corepack prepare pnpm@12.9.1 --activate


# --------------------------------------------------
# Builder: pełne zależności i kompilacja aplikacji
# --------------------------------------------------
FROM base AS builder

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY api/package.json ./api/package.json
COPY app/package.json ./app/package.json

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
       python3 make g++ \
    && pnpm install --frozen-lockfile

COPY . .

RUN pnpm --filter @sbank/api exec prisma generate
#RUN echo "=== Generated Prisma clients ===" \
#    && find /workspace -type d -path "*/.prisma/client" -print \
#    && echo "=== Generated default.js files ===" \
#    && find /workspace -path "*/.prisma/client/default.js" -print
RUN pnpm --filter @sbank/api build


# --------------------------------------------------
# Production dependencies: tylko zależności runtime
# --------------------------------------------------
FROM base AS production-deps

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY api/package.json ./api/package.json
COPY app/package.json ./app/package.json
COPY api/prisma ./api/prisma

# graphene-pk11 / pkcs11js mogą wymagać kompilacji natywnej.
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
       python3 make g++ \
    && pnpm install --prod --filter @sbank/api... --frozen-lockfile \
    && apt-get purge -y python3 make g++ \
    && apt-get autoremove -y \
    && rm -rf /var/lib/apt/lists/*


# --------------------------------------------------
# Runtime: minimalne środowisko uruchomieniowe
# --------------------------------------------------
FROM node:24-bookworm-slim AS runtime

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
       openssl ca-certificates softhsm2 opensc \
    && rm -rf /var/lib/apt/lists/*

# SoftHSM configuration
COPY api/docker/softhsm2.conf /opt/softhsm/softhsm2.conf

ENV SOFTHSM2_CONF=/opt/softhsm/softhsm2.conf
ENV PORT=3000

RUN chmod 644 /opt/softhsm/softhsm2.conf \
    && mkdir -p /var/lib/softhsm/tokens \
    && chown -R node:node /var/lib/softhsm \
    && chmod 700 /var/lib/softhsm \
    && chmod 700 /var/lib/softhsm/tokens

# SoftHSM initialization script
COPY api/docker/softhsm-init.sh /usr/local/bin/softhsm-init.sh

RUN sed -i 's/\r$//' /usr/local/bin/softhsm-init.sh \
    && chmod 755 /usr/local/bin/softhsm-init.sh

WORKDIR /workspace

# Production dependencies, preserving pnpm symlinks
COPY --from=production-deps --chown=node:node \
    /workspace/node_modules ./node_modules

COPY --from=production-deps --chown=node:node \
    /workspace/api/node_modules ./api/node_modules

# Compiled application and Prisma schema
COPY --from=builder --chown=node:node \
    /workspace/api/dist ./api/dist

COPY --from=builder --chown=node:node \
    /workspace/api/prisma ./api/prisma

WORKDIR /workspace/api

COPY --from=builder /workspace/node_modules/.pnpm/@prisma+client*/node_modules/.prisma/client/ /tmp/prisma-client/

RUN package_dir="$(dirname "$(node -p "require.resolve('@prisma/client')")")" \
    && target_dir="$(dirname "$package_dir")/../.prisma/client" \
    && mkdir -p "$target_dir" \
    && cp -a /tmp/prisma-client/. "$target_dir"/ \
    && chown -R node:node "$target_dir" \
    && rm -rf /tmp/prisma-client

EXPOSE 3000

USER node

ENTRYPOINT ["/usr/local/bin/softhsm-init.sh"]
CMD ["node", "dist/src/main.js"]
