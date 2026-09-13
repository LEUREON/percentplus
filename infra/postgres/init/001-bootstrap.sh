#!/bin/sh

set -eu

psql \
  --set=ON_ERROR_STOP=1 \
  --username "$POSTGRES_USER" \
  --dbname "$POSTGRES_DB" \
  --set=database_name="$POSTGRES_DB" \
  --set=migration_user="$MIGRATION_DB_USER" \
  --set=migration_password="$MIGRATION_DB_PASSWORD" \
  --set=app_user="$APP_DB_USER" \
  --set=app_password="$APP_DB_PASSWORD" <<'SQL'
CREATE EXTENSION IF NOT EXISTS pg_stat_statements;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

REVOKE CREATE ON SCHEMA public FROM PUBLIC;

SELECT format(
  'CREATE ROLE %I LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOINHERIT',
  :'migration_user',
  :'migration_password'
)
WHERE NOT EXISTS (
  SELECT 1
  FROM pg_roles
  WHERE rolname = :'migration_user'
)
\gexec

SELECT format(
  'CREATE ROLE %I LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOINHERIT',
  :'app_user',
  :'app_password'
)
WHERE NOT EXISTS (
  SELECT 1
  FROM pg_roles
  WHERE rolname = :'app_user'
)
\gexec

GRANT CONNECT ON DATABASE :"database_name" TO :"migration_user";
GRANT CREATE ON DATABASE :"database_name" TO :"migration_user";
GRANT CONNECT ON DATABASE :"database_name" TO :"app_user";

COMMENT ON ROLE :"migration_user" IS 'bank-scanner:migration';
COMMENT ON ROLE :"app_user" IS 'bank-scanner:application';

CREATE SCHEMA IF NOT EXISTS identity AUTHORIZATION :"migration_user";
CREATE SCHEMA IF NOT EXISTS catalog AUTHORIZATION :"migration_user";
CREATE SCHEMA IF NOT EXISTS publication AUTHORIZATION :"migration_user";
CREATE SCHEMA IF NOT EXISTS imports AUTHORIZATION :"migration_user";
CREATE SCHEMA IF NOT EXISTS consultations AUTHORIZATION :"migration_user";
CREATE SCHEMA IF NOT EXISTS advisory AUTHORIZATION :"migration_user";
CREATE SCHEMA IF NOT EXISTS content AUTHORIZATION :"migration_user";
CREATE SCHEMA IF NOT EXISTS audit AUTHORIZATION :"migration_user";
CREATE SCHEMA IF NOT EXISTS notifications AUTHORIZATION :"migration_user";
CREATE SCHEMA IF NOT EXISTS analytics AUTHORIZATION :"migration_user";

GRANT USAGE ON SCHEMA
  identity,
  catalog,
  publication,
  imports,
  consultations,
  advisory,
  content,
  audit,
  notifications,
  analytics
TO :"app_user";

SELECT format(
  'ALTER ROLE %I SET search_path TO pg_catalog, public',
  :'migration_user'
)
\gexec

SELECT format(
  'ALTER ROLE %I SET search_path TO pg_catalog, public',
  :'app_user'
)
\gexec

SELECT format(
  'ALTER ROLE %I SET timezone TO %L',
  :'migration_user',
  'UTC'
)
\gexec

SELECT format(
  'ALTER ROLE %I SET timezone TO %L',
  :'app_user',
  'UTC'
)
\gexec

SELECT format(
  'ALTER ROLE %I SET statement_timeout TO %L',
  :'app_user',
  '15s'
)
\gexec

SELECT format(
  'ALTER ROLE %I SET lock_timeout TO %L',
  :'app_user',
  '5s'
)
\gexec

COMMENT ON SCHEMA advisory IS
  'Regulated investment advisory data; production operations remain release-gated.';
COMMENT ON SCHEMA audit IS
  'Append-only application audit data; table privileges are granted by explicit migrations.';
SQL
