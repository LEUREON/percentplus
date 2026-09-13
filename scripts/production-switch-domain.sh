#!/bin/sh
# One-time migration from percentplus.ru to procentplus.ru. Run after git pull.
set -eu
umask 077
test "$(id -u)" -eq 0 || { echo "Run with sudo on the VPS." >&2; exit 1; }
root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$root"
prod() { docker compose --env-file "$root/.env.production" -f "$root/compose.production.yaml" "$@"; }
api_container=$(prod ps -q api)
api_image=$(docker inspect --format '{{.Config.Image}}' "$api_container")
case "$api_image" in percentplus-api:*) previous_tag=${api_image#percentplus-api:} ;; *) echo "Unexpected running API image" >&2; exit 1 ;; esac
for service in web crm; do
  running_image=$(docker inspect --format '{{.Config.Image}}' "$(prod ps -q "$service")")
  test "$running_image" = "percentplus-$service:$previous_tag" || { echo "Mixed release tags: review before migration" >&2; exit 1; }
done
current_origin=$(docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$api_container" | sed -n 's/^PUBLIC_SITE_ORIGIN=//p')
test "$current_origin" = https://percentplus.ru || { echo "Not an initial old-domain deployment; do not rerun this migration." >&2; exit 1; }
for domain in procentplus.ru www.procentplus.ru crm.procentplus.ru; do
  addresses=$(getent ahostsv4 "$domain" | awk '{print $1}' | sort -u)
  test "$addresses" = 135.106.210.44 || { echo "DNS not ready for $domain (expected only 135.106.210.44). No services changed." >&2; exit 1; }
done
RELEASE_TAG=$(git rev-parse HEAD)
export RELEASE_TAG
test "$RELEASE_TAG" != "$previous_tag" || { echo "Pull the new domain commit first." >&2; exit 1; }
prod config --quiet
sh scripts/production-backup.sh
backup_directory=$(mktemp -d "$root/backups/domain-XXXXXXXX")
cp -p .env.production "$backup_directory/environment"
old_release="$backup_directory/previous-release"
mkdir "$old_release"
# This commit preserves the exact pre-domain configuration, including intake flags.
git archive --format=tar d6d11ad964672ba3c5cc0e93de1370fa5fb17a71 -o "$backup_directory/previous-release.tar"
tar -xf "$backup_directory/previous-release.tar" -C "$old_release"
oldprod() { env RELEASE_TAG="$previous_tag" docker compose --env-file "$root/.env.production" -f "$old_release/compose.production.yaml" "$@"; }
# Generate a safely quoted settings-only rollback, without touching application data.
prod exec -T postgres psql -X -qAt -v ON_ERROR_STOP=1 -U bank_scanner_admin -d bank_scanner -c \
  "SELECT format('UPDATE content.site_setting SET seo=%L::jsonb, ai_access=%L::jsonb, advertising=%L::jsonb, analytics=%L::jsonb, revision=revision+1, updated_at=now() WHERE key=%L;',seo::text,ai_access::text,advertising::text,analytics::text,key) FROM content.site_setting WHERE key='primary'" \
  > "$backup_directory/restore-settings.sql"
test -s "$backup_directory/restore-settings.sql"
rollback() {
  echo "Domain switch failed. Restoring previous release; backup: $backup_directory" >&2
  # Stop writers before restoring the saved settings.
  prod stop api web crm || true
  if ! prod exec -T postgres psql -X -v ON_ERROR_STOP=1 -U bank_scanner_admin -d bank_scanner < "$backup_directory/restore-settings.sql"; then
    echo "Settings rollback failed. Closing public proxy; manual recovery required." >&2
    oldprod stop proxy || true
    return 1
  fi
  oldprod up -d --no-deps --no-build --wait --wait-timeout 120 api web crm && \
    oldprod up -d --no-deps --no-build --force-recreate --wait --wait-timeout 120 proxy || {
      echo "Rollback needs attention. Closing public proxy." >&2
      oldprod stop proxy || true
    }
}
trap 'rollback' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP
# Controlled maintenance prevents builds competing with live applications on 4 GB RAM.
env PUBLIC_LAUNCH_ENABLED=false RELEASE_TAG="$previous_tag" docker compose --env-file "$root/.env.production" \
  -f "$old_release/compose.production.yaml" up -d --no-deps --no-build --force-recreate proxy
prod stop api web crm
for service in tools api web crm; do prod build "$service"; done
prod run --rm --no-deps tools
prod exec -T postgres psql -X -v ON_ERROR_STOP=1 -U bank_scanner_admin -d bank_scanner < scripts/switch-procentplus-domain.sql
prod up -d --no-deps --no-build --wait --wait-timeout 180 api web crm
# Validate Caddy syntax without changing certificates or the running proxy.
docker run --rm --network none -v "$root/infra/production/Caddyfile:/etc/caddy/Caddyfile:ro" \
  caddy:2.11.4-alpine caddy adapt --config /etc/caddy/Caddyfile --adapter caddyfile > /dev/null
prod up -d --no-deps --no-build --force-recreate --wait --wait-timeout 120 proxy
for url in https://procentplus.ru/deposits https://procentplus.ru/privacy https://procentplus.ru/cookies https://crm.procentplus.ru/; do
  curl --fail --silent --show-error --location --retry 8 --retry-all-errors --retry-delay 5 \
    --connect-timeout 5 --max-time 15 --output /dev/null "$url"
  echo "HTTPS OK: $url"
done
status=$(curl --silent --show-error --max-time 20 --output /dev/null --write-out '%{http_code}' https://crm.procentplus.ru/api/v1/crm/banks)
test "$status" = 401 || { echo "Unexpected anonymous CRM API status: $status" >&2; exit 1; }
trap - EXIT INT TERM HUP
echo "Domain migration completed: https://procentplus.ru and https://crm.procentplus.ru"
echo "Previous images and backups retained: $backup_directory"
echo "Sign in again on the new domain. Mailboxes require separate setup."
