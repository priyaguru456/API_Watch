#!/bin/sh
set -e

APP_PW=$(cat /run/secrets/app_db_password)
DB_HOST=${PG_HOST:-postgres}
DB_PORT=${PG_PORT:-5432}
DB_NAME=${PG_DATABASE:-apiwatch}

cat > /tmp/userlist.txt <<EOF
"apiwatch_app" "${APP_PW}"
EOF

cat > /tmp/pgbouncer.ini <<EOF
[databases]
${DB_NAME} = host=${DB_HOST} port=${DB_PORT} dbname=${DB_NAME}

[pgbouncer]
listen_addr = 0.0.0.0
listen_port = 6432
auth_type = scram-sha-256
auth_file = /tmp/userlist.txt
pool_mode = transaction
max_client_conn = 200
default_pool_size = 25
reserve_pool_size = 5
ignore_startup_parameters = extra_float_digits,options
pidfile = /tmp/pgbouncer.pid
EOF

exec pgbouncer /tmp/pgbouncer.ini
