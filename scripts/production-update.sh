#!/bin/sh
# Update the reviewed application release, never PostgreSQL, volumes or credentials.
set -eu
umask 077
test "$(id -u)" -eq 0 || { echo "Run with sudo on the VPS." >&2; exit 1; }
root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$root"
git_safe() { git -c safe.directory="$root" "$@"; }
test -f .env.production || { echo "Missing .env.production" >&2; exit 1; }
git_safe diff --quiet HEAD -- . || {
  echo "Tracked files have local changes. Review them before updating; nothing stopped." >&2
  exit 1
}
# Freeze the reviewed 0000–0054 history and validate the additive 0055 grant and journal.
git_safe diff --quiet bd6cd6d -- packages/database/migrations \
  ':(exclude)packages/database/migrations/0055_ai_auditor_document_deletion.sql' \
  ':(exclude)packages/database/migrations/meta/_journal.json' || {
  echo "Historical migrations differ from reviewed release bd6cd6d. Nothing stopped." >&2
  exit 1
}
if ! printf '%s\n' \
  '2660711e946e4cfb71f623180dee64c1cd65371de1ed0e75ab5d21b4e6fac918  packages/database/migrations/0055_ai_auditor_document_deletion.sql' \
  'bb1b3ef65951778b33db47f7bbc41b4d63a40e75c25a8e531753b25de4495a3c  packages/database/migrations/meta/_journal.json' \
  | sha256sum --check --status; then
  echo "Migration 0055 or the migration journal differs from the reviewed release. Nothing stopped." >&2
  exit 1
fi
RELEASE_TAG=$(git_safe rev-parse HEAD)
export RELEASE_TAG
prod() { docker compose --env-file "$root/.env.production" -f "$root/compose.production.yaml" "$@"; }
mkdir -p backups
exec 9>backups/production-update.lock
flock -n 9 || { echo "Another update is running." >&2; exit 1; }
prod config --quiet
test "$(prod exec -T proxy printenv PUBLIC_LAUNCH_ENABLED)" = true || {
  echo "This updater requires an already launched site; launch settings are not changed." >&2
  exit 1
}
# Reviewed baselines through 0055; the new migration only adds DELETE permission on AI documents.
latest=$(prod exec -T postgres sh -c 'psql -X -qAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT max(created_at) FROM migrations.__drizzle_migrations"')
case "$latest" in
  1789678060352|1789694472207|1789697292354|1789726116432|1790179200000|1790182800000|1790190000000|1790193600000|1790206664811|1790206877878|1790466618857|1790760250166|1790818212878|1791135200000|1791150447362|1791151053652|1791154265486|1792254600000) ;;
  *) echo "Unreviewed migration baseline: $latest. Nothing stopped." >&2; exit 1 ;;
esac
backup_directory=$(mktemp -d "$root/backups/update-XXXXXXXX")
cp -p .env.production "$backup_directory/environment"
cp -p compose.production.yaml "$backup_directory/compose.production.yaml"
cp -p infra/production/Caddyfile "$backup_directory/Caddyfile"
rollback_file="$backup_directory/rollback.yaml"
printf 'services:\n' > "$rollback_file"
# Save each exact image independently: existing installations may use mixed tags.
for service in api web crm; do
  container=$(prod ps -a -q "$service")
  test -n "$container" || { echo "Missing container: $service" >&2; exit 1; }
  image_id=$(docker inspect --format '{{.Image}}' "$container")
  rollback_tag="percentplus-$service:rollback-$(basename "$backup_directory")"
  docker image tag "$image_id" "$rollback_tag"
  printf '  %s:\n    image: %s\n' "$service" "$rollback_tag" >> "$rollback_file"
done
sh scripts/production-backup.sh
oldprod() {
  docker compose --env-file "$root/.env.production" -f "$root/compose.production.yaml" \
    -f "$rollback_file" "$@"
}
finish() {
  result=$?
  trap - EXIT HUP INT TERM
  if [ "$result" -ne 0 ]; then
    echo "UPDATE FAILED. Restoring previous application images. Backup: $backup_directory" >&2
    # No automatic database restore: that could discard customer data.
    # Migrations in this reviewed release are backward compatible with the old app.
    if oldprod up -d --no-deps --no-build --wait --wait-timeout 180 api web crm && \
      PUBLIC_LAUNCH_ENABLED=true prod up -d --no-deps --no-build --force-recreate proxy; then
      echo "Previous application images restored. Database was NOT restored." >&2
    else
      echo "Automatic recovery failed. Keeping public access closed; manual recovery required." >&2
      PUBLIC_LAUNCH_ENABLED=false prod up -d --no-deps --no-build --force-recreate proxy || prod stop proxy || true
    fi
  fi
  exit "$result"
}
trap finish EXIT
trap 'exit 130' INT
trap 'exit 143' HUP TERM
echo "Updating release $RELEASE_TAG. Temporary maintenance begins."
PUBLIC_LAUNCH_ENABLED=false prod up -d --no-deps --no-build --force-recreate proxy
prod stop web crm api
for service in tools api web crm; do
  prod build "$service"
done
prod run --rm --no-deps -T tools pnpm --filter @bank-scanner/database db:migrate
prod up -d --no-deps --no-build --wait --wait-timeout 180 api web crm
prod exec -T api node dist/ai-rate-auditor/verify-source-certificates.js
# Check actual review queries, not just a shallow process health endpoint.
bank_path=$(prod exec -T api node -e '
  (async () => {
    const base = "http://127.0.0.1:4000/api/v1";
    const banks = await fetch(base + "/banks?limit=1");
    if (!banks.ok) throw new Error("Bank directory failed");
    const data = await banks.json();
    const slug = data.items?.[0]?.slug;
    if (!slug) throw new Error("Bank catalog is empty");
    for (const sort of ["newest", "positive", "negative", "most_rated"]) {
      const r = await fetch(base + "/banks/" + encodeURIComponent(slug) + "/reviews?sort=" + sort + "&page=1");
      if (!r.ok) throw new Error("Review query failed: " + sort);
      const d = await r.json();
      if (!Array.isArray(d.items) || typeof d.summary?.totalCount !== "number") throw new Error("Invalid reviews response");
    }
    const crm = await fetch(base + "/crm/reviews");
    if (crm.status !== 401) throw new Error("Anonymous CRM access not rejected");
    console.error("API review queries OK; anonymous CRM access rejected (401).");
    console.log("/banks/" + encodeURIComponent(slug));
  })().catch(e => { console.error(e.message); process.exit(1); });')
case "$bank_path" in
  /banks/?*) ;;
  *) echo "Missing bank page path from API validation." >&2; exit 1 ;;
esac
PUBLIC_LAUNCH_ENABLED=true prod up -d --no-deps --no-build --force-recreate proxy
for url in https://procentplus.ru/deposits "https://procentplus.ru$bank_path" https://crm.procentplus.ru/; do
  curl --fail --silent --show-error --location --retry 3 --retry-all-errors --retry-delay 3 \
    --connect-timeout 5 --max-time 20 --output /dev/null "$url"
  echo "HTTPS OK: $url"
done
prod ps
echo "UPDATE_OK: $RELEASE_TAG"
echo "Rollback images and protected configuration retained: $backup_directory"
echo "Copy database backups to protected storage outside this VPS."
