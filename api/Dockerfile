FROM node:24-bookworm-slim

# softhsm2: PKCS#11 token holding the transfer-confirmation signing key (B-28).
# opensc: pkcs11-tool, an independent client used to inspect the token (docs, demo).
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates softhsm2 opensc \
    && rm -rf /var/lib/apt/lists/*

# Token directory, owned by the unprivileged user the API runs as. The compose volume `softhsm_tokens`
# is mounted here and inherits this ownership on first use.
# Debian's /etc/softhsm is readable only by the `softhsm` group, so our config lives in /opt/softhsm.
COPY api/docker/softhsm2.conf /opt/softhsm/softhsm2.conf
ENV SOFTHSM2_CONF=/opt/softhsm/softhsm2.conf
RUN chmod 644 /opt/softhsm/softhsm2.conf \
    && mkdir -p /var/lib/softhsm/tokens \
    && chown -R node:node /var/lib/softhsm \
    && chmod 700 /var/lib/softhsm/tokens

COPY api/docker/softhsm-init.sh /usr/local/bin/softhsm-init.sh
# Strip CR in case the script was checked out on Windows with core.autocrlf.
RUN sed -i 's/\r$//' /usr/local/bin/softhsm-init.sh && chmod 755 /usr/local/bin/softhsm-init.sh

WORKDIR /workspace

RUN corepack enable && corepack prepare pnpm@12.9.1 --activate

# Workspace manifests and lockfile
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY api/package.json ./api/package.json
COPY app/package.json ./app/package.json

# Install workspace dependencies. pkcs11js (native binding of graphene-pk11) is compiled with node-gyp,
# so the C++ toolchain is installed and removed in the same layer to keep it out of the image.
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 make g++ \
    && pnpm install --frozen-lockfile \
    && apt-get purge -y python3 make g++ \
    && apt-get autoremove -y \
    && rm -rf /var/lib/apt/lists/*

# Copy application source
COPY . .

# Generate Prisma Client and build API
RUN pnpm --filter @sbank/api exec prisma generate
RUN pnpm --filter @sbank/api build

WORKDIR /workspace/api

ENV PORT=3000

EXPOSE 3000

RUN chown -R node:node /workspace
USER node

ENTRYPOINT ["/usr/local/bin/softhsm-init.sh"]
CMD ["node", "dist/src/main.js"]
