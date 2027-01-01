# S-Bank Kubernetes baseline – step 1

This patch prepares the existing Kubernetes manifests for a coherent baseline deployment. It does not introduce vulnerable/hardened differences.

## Changes

1. Adds the root `infra/kubernetes/kustomization.yaml` that composes namespace, PostgreSQL, Keycloak, API and Caddy resources.
2. Mounts the existing PostgreSQL initialization SQL into the PostgreSQL container. This creates the `keycloak` database, matching the Docker Compose setup.
3. Configures Keycloak to import the realm from the already-present `infra/kubernetes/keycloak/realm/sbank-realm.json` ConfigMap.
4. Adds `infra/kubernetes/scripts/build-load-images.sh` to build the API and custom Keycloak images and load them into the `sbank` kind cluster.

## Apply on branches

Apply these same baseline changes to `vulnerable` first, commit them, then cherry-pick that commit onto `hardened`. Do not apply experimental security differences yet.

## Validation

From the repository root:

```bash
kubectl kustomize infra/kubernetes
```

This should render all resources, including the generated ConfigMaps. Then, after the `sbank` kind cluster exists:

```bash
./infra/kubernetes/scripts/build-load-images.sh
```

The cluster uses `disableDefaultCNI: true`; install and verify Calico before deploying workloads. Required Kubernetes Secrets are not created by this patch. Create them before applying the manifests. The Caddy mTLS Secret must contain keys named `ca.crt`, `server.crt`, and `server.key`.

Important: PostgreSQL init scripts execute only when the data directory is empty. If PostgreSQL has already initialized its PVC, adding the init ConfigMap will not create the `keycloak` database retroactively. For a disposable lab cluster, recreate the cluster/PVC or create the database manually. Do not delete persistent data unless it is known to be disposable.
