#!/bin/sh

set -eu

migration_check_root=$(CDPATH= cd -- "$(dirname -- "$0")/../../.." && pwd)
cd "$migration_check_root"

for migration_check_variable in POSTGRES_USER POSTGRES_PORT MIGRATION_DB_USER MIGRATION_DB_PASSWORD; do
  migration_check_value=$(sed -n "s/^${migration_check_variable}=//p" ./.env | tail -n 1)
  if [ -z "$migration_check_value" ]; then
    echo "Missing ${migration_check_variable} in .env" >&2
    exit 1
  fi
  export "$migration_check_variable=$migration_check_value"
done

migration_check_db="bank_scanner_migration_check_$$"

case "$migration_check_db" in
  bank_scanner_migration_check_[0-9]*) ;;
  *)
    echo "Unsafe migration check database name: $migration_check_db" >&2
    exit 1
    ;;
esac

migration_check_exists=$(docker compose exec -T postgres \
  psql -U "$POSTGRES_USER" -d postgres -Atc \
  "select 1 from pg_database where datname = '$migration_check_db'")

if [ -n "$migration_check_exists" ]; then
  echo "Refusing to reuse existing database: $migration_check_db" >&2
  exit 1
fi

migration_check_created=false

cleanup_migration_check() {
  if [ "$migration_check_created" = true ]; then
    docker compose exec -T postgres \
      dropdb -U "$POSTGRES_USER" --if-exists "$migration_check_db" >/dev/null
  fi
}

trap cleanup_migration_check EXIT

docker compose exec -T postgres \
  createdb -U "$POSTGRES_USER" "$migration_check_db"
migration_check_created=true

docker compose exec -T -e POSTGRES_DB="$migration_check_db" postgres \
  /docker-entrypoint-initdb.d/001-bootstrap.sh >/dev/null

MIGRATION_DATABASE_URL="postgresql://${MIGRATION_DB_USER}:${MIGRATION_DB_PASSWORD}@127.0.0.1:${POSTGRES_PORT}/${migration_check_db}" \
  corepack pnpm --filter @bank-scanner/database db:migrate >/dev/null

migration_check_counts=$(docker compose exec -T postgres \
  psql -U "$POSTGRES_USER" -d "$migration_check_db" -Atc \
  "select
    (select count(*) from information_schema.tables
      where table_schema in ('identity', 'catalog', 'consultations', 'content', 'audit')
        and table_type = 'BASE TABLE')
    || ':' || (select count(*) from identity.role)
    || ':' || (select count(*) from identity.permission)
    || ':' || (select count(*) from migrations.__drizzle_migrations);")

if [ "$migration_check_counts" != "39:8:21:59" ]; then
  echo "Unexpected migration result: $migration_check_counts" >&2
  exit 1
fi

migration_check_missing_fk_indexes=$(docker compose exec -T postgres \
  psql -U "$POSTGRES_USER" -d "$migration_check_db" -Atc \
  "select conrelid::regclass::text || ':' || attribute.attname
   from pg_constraint constraint_definition
   join lateral unnest(constraint_definition.conkey)
     with ordinality key_column(attnum, ordinality) on true
   join pg_attribute attribute
     on attribute.attrelid = constraint_definition.conrelid
    and attribute.attnum = key_column.attnum
   where constraint_definition.contype = 'f'
     and constraint_definition.connamespace in (
       'identity'::regnamespace,
       'catalog'::regnamespace,
       'consultations'::regnamespace,
       'audit'::regnamespace,
       'content'::regnamespace
     )
     and not exists (
       select 1
       from pg_index table_index
       where table_index.indrelid = constraint_definition.conrelid
         and key_column.attnum = any(table_index.indkey)
     )
   order by 1;")

if [ -n "$migration_check_missing_fk_indexes" ]; then
  echo "Foreign keys without indexes:" >&2
  echo "$migration_check_missing_fk_indexes" >&2
  exit 1
fi

echo "Migration check passed: $migration_check_counts"
