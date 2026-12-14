#!/usr/bin/env bash
# Build all images, load them into k3s and roll out.
# Usage: scripts/deploy.sh [tag]   (tag defaults to the current git commit)
# Runs from CI on every push to main (and on PRs, against a throwaway k3s);
# can also be run by hand on the server. Needs only docker, kubectl and k3s.
set -euo pipefail
cd "$(dirname "$0")/.."

TAG="${1:-$(git rev-parse HEAD)}"
# The file agent and the runtime run inside every workspace. Their tags change
# only when their code does, so workspaces are restarted (below) only when needed.
FILE_AGENT_IMAGE="cloud-ide-file-agent:$(git rev-parse --short=12 HEAD:workspace-manager/file-agent)"
RUNTIME_IMAGE="cloudcode:$(git rev-parse --short=12 HEAD:workspace-runtime)"
NAMESPACE=cloud-ide
SUDO=""
[ "$(id -u)" -ne 0 ] && SUDO="sudo -n"

manifests="$(mktemp -d)"
trap 'rm -rf "$manifests"' EXIT
cp k8s/* "$manifests/"
sed -i "s/newTag: .*/newTag: $TAG/" "$manifests/kustomization.yaml"
sed -i "s|value: cloud-ide-file-agent:.*|value: $FILE_AGENT_IMAGE|" "$manifests/workspace-manager.yaml"
grep -q "value: $FILE_AGENT_IMAGE" "$manifests/workspace-manager.yaml"
sed -i "s|value: cloudcode:.*|value: $RUNTIME_IMAGE|" "$manifests/workspace-manager.yaml"
grep -q "value: $RUNTIME_IMAGE" "$manifests/workspace-manager.yaml"

# Fail in seconds, before the slow image builds, if the cluster would reject the
# manifests (e.g. the deployer account lacks a permission they need).
echo "==> Checking manifests against the cluster (dry run)"
if ! kubectl apply -k "$manifests" --dry-run=server >/dev/null; then
  echo "::error title=Deploy blocked::The cluster rejected the manifests (see above)." \
    "If it says 'forbidden', an admin must run on the server:" \
    "sudo kubectl apply -f infra/cluster-setup.yaml" >&2
  exit 1
fi

echo "==> Building images ($TAG)"
docker build -t "cloud-ide-backend:$TAG" --build-arg "APP_VERSION=$TAG" backend
docker build -t "cloud-ide-frontend:$TAG" frontend
docker build -f workspace-manager/dockerfile \
  -t "cloud-ide-workspace-manager:$TAG" workspace-manager
docker build -f workspace-manager/file-agent/dockerfile \
  -t "$FILE_AGENT_IMAGE" workspace-manager/file-agent
docker build -t "$RUNTIME_IMAGE" workspace-runtime

echo "==> Importing images into k3s"
docker save "cloud-ide-backend:$TAG" "cloud-ide-frontend:$TAG" \
  "cloud-ide-workspace-manager:$TAG" "$FILE_AGENT_IMAGE" \
  "$RUNTIME_IMAGE" \
  | $SUDO /usr/local/bin/k3s ctr -n k8s.io images import -

echo "==> Database credentials"
# Created once; don't rotate it, the data volume keeps the original password.
if kubectl -n "$NAMESPACE" get secret postgres-credentials >/dev/null 2>&1; then
  echo "secret postgres-credentials already exists"
else
  DB_PASSWORD="$(openssl rand -hex 24)"
  kubectl -n "$NAMESPACE" create secret generic postgres-credentials \
    --from-literal=password="$DB_PASSWORD" \
    --from-literal=database-url="postgres://cloudide:$DB_PASSWORD@postgres:5432/cloudide"
  unset DB_PASSWORD
fi

echo "==> Workspace manager token"
# Created once; workspace-manager reads it, and so will the backend (US04).
if kubectl -n "$NAMESPACE" get secret workspace-manager-token >/dev/null 2>&1; then
  echo "secret workspace-manager-token already exists"
else
  kubectl -n "$NAMESPACE" create secret generic workspace-manager-token \
    --from-literal=token="$(openssl rand -hex 32)"
fi

echo "==> Groq API key (Ctrl+I autocomplete)"
# Comes from the GROQ_API_KEY secret in GitHub Actions. Without it the secret is
# left as it is (optional in k8s/backend.yaml) and autocomplete answers
# "Groq is not configured.". Never echo the key.
GROQ_CHANGED=""
if [ -n "${GROQ_API_KEY:-}" ]; then
  want="$(printf '%s' "$GROQ_API_KEY" | openssl base64 -A)"
  have="$(kubectl -n "$NAMESPACE" get secret groq-api-key \
    -o jsonpath='{.data.api-key}' 2>/dev/null || true)"
  if [ "$want" = "$have" ]; then
    echo "secret groq-api-key is up to date"
  else
    printf '%s' "$GROQ_API_KEY" | kubectl -n "$NAMESPACE" create secret generic groq-api-key \
      --from-file=api-key=/dev/stdin --dry-run=client -o yaml | kubectl apply -f -
    GROQ_CHANGED=1
  fi
  unset want have
else
  echo "GROQ_API_KEY not set; leaving secret groq-api-key unchanged"
fi

echo "==> Applying manifests"
kubectl apply -k "$manifests"
# Env vars are read at pod start, so a new key needs a restart.
if [ -n "$GROQ_CHANGED" ]; then
  kubectl -n "$NAMESPACE" rollout restart deployment/backend
fi

echo "==> Waiting for rollout"
kubectl -n "$NAMESPACE" rollout status statefulset/postgres --timeout=180s
kubectl -n "$NAMESPACE" rollout status deployment/backend --timeout=180s
kubectl -n "$NAMESPACE" rollout status deployment/frontend --timeout=180s
kubectl -n "$NAMESPACE" rollout status deployment/workspace-manager --timeout=180s

echo "==> Workspaces: file agent $FILE_AGENT_IMAGE, runtime $RUNTIME_IMAGE"
# Workspaces created by earlier deploys still run their old images. Only those
# whose images differ change (and restart); the files stay on the volume.
# The init container also uses the runtime image, but workspaces created before
# it was added don't have one, so each workspace gets its own list.
WORKSPACES=app.kubernetes.io/managed-by=workspace-manager
workspaces="$(kubectl -n "$NAMESPACE" get deployment -l "$WORKSPACES" -o name)"
for workspace in $workspaces; do
  images=("file-agent=$FILE_AGENT_IMAGE" "workspace-runtime=$RUNTIME_IMAGE")
  init="$(kubectl -n "$NAMESPACE" get "$workspace" -o jsonpath='{.spec.template.spec.initContainers[*].name}')"
  [ "$init" = workspace-permissions ] && images+=("workspace-permissions=$RUNTIME_IMAGE")
  kubectl -n "$NAMESPACE" set image "$workspace" "${images[@]}"
done

echo "==> Cleaning up old images"
docker images --format '{{.Repository}}:{{.Tag}}' \
  | grep -E '^cloud-ide-(backend|frontend|workspace-manager):' | grep -v ":$TAG\$" \
  | xargs -r docker rmi >/dev/null || true
docker images --format '{{.Repository}}:{{.Tag}}' \
  | grep '^cloud-ide-file-agent:' | grep -vx "$FILE_AGENT_IMAGE" \
  | xargs -r docker rmi >/dev/null || true
docker images --format '{{.Repository}}:{{.Tag}}' \
  | grep '^cloudcode:' | grep -vx "$RUNTIME_IMAGE" \
  | xargs -r docker rmi >/dev/null || true
docker builder prune -f --filter until=72h >/dev/null || true

echo "==> Deployed $TAG"
