#!/bin/sh
# Explicit initial public launch; never invoked by builds or regular updates.
set -eu
umask 077
test "$(id -u)" -eq 0 || { echo "Run with sudo on the VPS." >&2; exit 1; }
root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$root"
prod() { docker compose --env-file "$root/.env.production" -f "$root/compose.production.yaml" "$@"; }
api_container=$(prod ps -q api)
test -n "$api_container" || { echo "API is not running." >&2; exit 1; }
api_image=$(docker inspect --format '{{.Config.Image}}' "$api_container")
case "$api_image" in percentplus-api:*) RELEASE_TAG=${api_image#percentplus-api:} ;; *) echo "Unexpected API image" >&2; exit 1 ;; esac
export RELEASE_TAG
prod config --quiet
test "$(prod exec -T proxy printenv PUBLIC_LAUNCH_ENABLED)" = false || {
  echo "Already open: initial-launch script will not run again." >&2; exit 1;
}
ready=$(prod exec -T postgres psql -X -qAt -v ON_ERROR_STOP=1 -U bank_scanner_admin -d bank_scanner -c \
  "SELECT EXISTS (SELECT FROM catalog.deposit_offer WHERE current_published_version_id IS NOT NULL) AND EXISTS (SELECT FROM identity.crm_user u JOIN identity.crm_user_role ur ON ur.user_id=u.id JOIN identity.role r ON r.id=ur.role_id WHERE u.status='active' AND u.archived_at IS NULL AND r.code='administrator')")
test "$ready" = t || { echo "Catalog or active administrator is missing." >&2; exit 1; }
sh scripts/production-backup.sh
backup_directory=$(mktemp -d "$root/backups/launch-XXXXXXXX")
cp -p .env.production "$backup_directory/environment"
cp -p compose.production.yaml "$backup_directory/compose.production.yaml"
rollback() {
  echo "Launch failed; restoring previous flags. Backup: $backup_directory" >&2
  cp -p "$backup_directory/environment" "$root/.env.production"
  prod up -d --no-deps --no-build --wait --wait-timeout 120 api proxy || {
    echo "Rollback needs attention; stop proxy to keep public access closed." >&2
    prod stop proxy || true
  }
}
trap 'rollback' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP
docker run --rm --network none -v "$root:/workspace" node:24.18.0-bookworm-slim \
  node /workspace/scripts/production-enable-features.mjs /workspace/.env.production
prod config --quiet
# API first, while the proxy still serves maintenance. Never recreate the database.
prod up -d --no-deps --no-build --wait --wait-timeout 120 api
prod exec -T api node -e '
  fetch("http://127.0.0.1:4000/api/v1/consultation-requests/config")
    .then(async r=>{const d=await r.json(); if(!r.ok || !d.enabled) process.exit(1);})
    .catch(()=>process.exit(1));'
prod up -d --no-deps --no-build --wait --wait-timeout 120 proxy
for url in https://procentplus.ru/deposits https://procentplus.ru/privacy https://procentplus.ru/cookies https://crm.procentplus.ru/; do
  curl --fail --silent --show-error --location --max-time 30 --output /dev/null "$url"
  echo "HTTPS OK: $url"
done
status=$(curl --silent --show-error --max-time 20 --output /dev/null --write-out '%{http_code}' https://crm.procentplus.ru/api/v1/crm/banks)
test "$status" = 401 || { echo "Unexpected anonymous CRM API status: $status" >&2; exit 1; }
trap - EXIT INT TERM HUP
echo "Site and CRM are open. Consultation intake enabled. Anonymous CRM access rejected (401)."
echo "Configuration backup: $backup_directory"
