#!/bin/sh
# Interactive first-admin setup. Password input stays inside the temporary container.
set -eu
test "$(id -u)" -eq 0 || { echo "Run with sudo on the VPS." >&2; exit 1; }
root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$root"
prod() { docker compose --env-file "$root/.env.production" -f "$root/compose.production.yaml" "$@"; }
api_container=$(prod ps -q api)
test -n "$api_container" || { echo "API container is not running." >&2; exit 1; }
api_image=$(docker inspect --format '{{.Config.Image}}' "$api_container")
case "$api_image" in percentplus-api:*) RELEASE_TAG=${api_image#percentplus-api:} ;; *) echo "Unexpected API image" >&2; exit 1 ;; esac
export RELEASE_TAG
docker image inspect "percentplus-tools:$RELEASE_TAG" > /dev/null
existing=$(prod exec -T postgres psql -X -qAt -v ON_ERROR_STOP=1 -U bank_scanner_admin -d bank_scanner \
  -c 'SELECT count(*) FROM identity.crm_user')
test "$existing" = 0 || { echo "CRM users already exist. Refusing to change existing credentials." >&2; exit 1; }
test "$(prod exec -T proxy printenv PUBLIC_LAUNCH_ENABLED)" = false || {
  echo "Run initial setup before public launch." >&2; exit 1;
}
prod run --rm --no-deps -v "$root/scripts/production-admin-prompt.sh:/tmp/admin-prompt.sh:ro" tools sh /tmp/admin-prompt.sh
echo "Administrator setup completed. Public launch remains disabled."
