#!/bin/sh
set -eu
umask 077

root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$root"
env_file=${PRODUCTION_ENV_FILE:-$root/.env.production}
backup_directory=${PRODUCTION_BACKUP_DIR:-$root/backups}
test -f "$env_file" || { echo "Missing production environment file" >&2; exit 1; }
mkdir -p "$backup_directory"
chmod 700 "$backup_directory"
temporary=$(mktemp "$backup_directory/.postgres.XXXXXX")
trap 'rm -f "$temporary"' EXIT HUP INT TERM

docker compose --env-file "$env_file" -f compose.production.yaml exec -T postgres \
  sh -c 'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom' > "$temporary"
test -s "$temporary"
# Checks archive readability, not a substitute for a full isolated restore test.
docker compose --env-file "$env_file" -f compose.production.yaml exec -T postgres \
  pg_restore --list < "$temporary" > /dev/null
destination="$backup_directory/postgres-$(date -u +%Y%m%dT%H%M%SZ)-$$.dump"
mv "$temporary" "$destination"
trap - EXIT HUP INT TERM
echo "Backup created: $destination"
echo "Copy it to protected storage outside this VPS; local backups alone are insufficient."
