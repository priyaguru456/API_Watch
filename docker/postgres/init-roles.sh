#!/bin/sh
set -e

MIGRATOR_PW=$(cat /run/secrets/migrator_password)
APP_PW=$(cat /run/secrets/app_db_password)

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
  DO \$\$
  BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'apiwatch_migrator') THEN
      CREATE ROLE apiwatch_migrator WITH LOGIN PASSWORD '${MIGRATOR_PW}' NOSUPERUSER NOCREATEDB NOCREATEROLE;
    ELSE
      ALTER ROLE apiwatch_migrator WITH PASSWORD '${MIGRATOR_PW}';
    END IF;

    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'apiwatch_app') THEN
      CREATE ROLE apiwatch_app WITH LOGIN PASSWORD '${APP_PW}' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
    ELSE
      ALTER ROLE apiwatch_app WITH PASSWORD '${APP_PW}';
    END IF;

    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'apiwatch_readonly') THEN
      CREATE ROLE apiwatch_readonly WITH LOGIN PASSWORD '${APP_PW}' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
    END IF;
  END
  \$\$;

  GRANT ALL PRIVILEGES ON DATABASE "${POSTGRES_DB}" TO apiwatch_migrator;
  ALTER SCHEMA public OWNER TO apiwatch_migrator;
  GRANT USAGE, CREATE ON SCHEMA public TO apiwatch_migrator;
  GRANT CONNECT ON DATABASE "${POSTGRES_DB}" TO apiwatch_app;
  GRANT USAGE ON SCHEMA public TO apiwatch_app;
EOSQL
