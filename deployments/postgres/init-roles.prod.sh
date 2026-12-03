#!/bin/sh
set -eu

if [ -z "${TUTORGRID_DB_APP_PASSWORD:-}" ]; then
  echo "ERROR: TUTORGRID_DB_APP_PASSWORD must be set for production PostgreSQL role initialization." >&2
  exit 1
fi

psql -v ON_ERROR_STOP=1 \
  --username "${POSTGRES_USER}" \
  --dbname "${POSTGRES_DB}" \
  -v app_password="${TUTORGRID_DB_APP_PASSWORD}" <<'EOSQL'
SELECT format(
  'CREATE ROLE tutorgrid_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS PASSWORD %L',
  :'app_password'
)
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tutorgrid_app')
\gexec

GRANT CONNECT ON DATABASE tutorgrid TO tutorgrid_app;
GRANT USAGE ON SCHEMA public TO tutorgrid_app;

ALTER DEFAULT PRIVILEGES FOR ROLE tutorgrid_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO tutorgrid_app;
ALTER DEFAULT PRIVILEGES FOR ROLE tutorgrid_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO tutorgrid_app;
EOSQL
