#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
CLUSTER_NAME="${KIND_CLUSTER_NAME:-sbank}"
cd "$ROOT_DIR"

for cmd in docker kind; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "Missing required command: $cmd" >&2
    exit 1
  fi
done

if ! kind get clusters | grep -Fxq "$CLUSTER_NAME"; then
  echo "kind cluster '$CLUSTER_NAME' not found." >&2
  echo "Create it first using infra/kubernetes/kind-config.yaml." >&2
  exit 1
fi

echo '[1/4] Building API image...'
docker build -t s-bank-api:k8s-test -f api/Dockerfile .

echo '[2/4] Building Keycloak image...'
docker build -t s-bank-keycloak:k8s-test -f infra/keycloak/Dockerfile infra/keycloak

echo '[3/4] Loading API image into kind...'
kind load docker-image s-bank-api:k8s-test --name "$CLUSTER_NAME"

echo '[4/4] Loading Keycloak image into kind...'
kind load docker-image s-bank-keycloak:k8s-test --name "$CLUSTER_NAME"

echo 'Images built and loaded successfully.'
