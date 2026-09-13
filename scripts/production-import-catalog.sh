#!/bin/sh
# Run on the VPS with sudo. Import only an inspected artifact with its expected SHA-256.
set -eu
umask 077
test "$(id -u)" -eq 0 || { echo "Run with sudo on the VPS." >&2; exit 1; }
test "$#" -eq 2 || { echo "Usage: sudo sh scripts/production-import-catalog.sh EXPORT_DIRECTORY EXPECTED_SHA256" >&2; exit 1; }
root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
artifact_directory=$(CDPATH= cd -- "$1" && pwd)
expected_hash=$2
case "$expected_hash" in *[!0-9a-f]*|'') echo "Invalid SHA-256" >&2; exit 1 ;; esac
test "${#expected_hash}" -eq 64 || { echo "Invalid SHA-256 length" >&2; exit 1; }
cd "$artifact_directory"
printf '%s  catalog-import.sql\n' "$expected_hash" | sha256sum --check --status
cd "$root"
test -f .env.production
# Refuse to run after public launch. Never source or print secret configuration.
awk -F= '$1=="PUBLIC_LAUNCH_ENABLED" {n++; if ($2=="false") ok++} END {exit !(n==1 && ok==1)}' .env.production || {
  echo "PUBLIC_LAUNCH_ENABLED must explicitly be false." >&2; exit 1;
}
prod() { docker compose --env-file "$root/.env.production" -f "$root/compose.production.yaml" "$@"; }
test "$(prod exec -T proxy printenv PUBLIC_LAUNCH_ENABLED)" = false || {
  echo "Running proxy is not in maintenance mode." >&2; exit 1;
}
sh "$root/scripts/production-backup.sh"
# The SQL requires empty catalog tables, untouched default settings and matching schema.
# Any failure rolls back all imported data and the temporary trigger/sequence changes.
prod exec -T postgres psql -X -v ON_ERROR_STOP=1 -U bank_scanner_admin -d bank_scanner \
  < "$artifact_directory/catalog-import.sql"
echo "Catalog import completed. Public launch remains disabled."
