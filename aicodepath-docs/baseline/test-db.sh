#!/usr/bin/env bash
# Disposable PostgreSQL for the backend tests. The test fixtures truncate every
# table, so TEST_DATABASE_URL must only ever point at this database:
#   postgresql+asyncpg://mindflow_test:mindflow_test@localhost:5435/mindflow_test
set -euo pipefail

CONTAINER=mindflow-test-db
IMAGE=postgres:15
PORT=5435
NAME=mindflow_test # user, password and database

usage() {
  echo "usage: $0 start|reset|stop" >&2
  exit 2
}

# -h 127.0.0.1 matters: while initialising, the image runs a temporary server
# that listens on the Unix socket only and would report ready too early.
wait_until_ready() {
  for _ in $(seq 1 60); do
    if docker exec "$CONTAINER" pg_isready -q -h 127.0.0.1 -U "$NAME" -d "$NAME"; then
      return 0
    fi
    sleep 1
  done
  echo "test database not ready after 60s" >&2
  docker logs --tail 20 "$CONTAINER" >&2
  return 1
}

start() {
  if docker container inspect "$CONTAINER" >/dev/null 2>&1; then
    docker start "$CONTAINER" >/dev/null
  else
    # The teardown truncates every table after each test. With durability on that
    # took 49s per test here, so the throwaway data stays in memory.
    docker run -d --name "$CONTAINER" --tmpfs /var/lib/postgresql/data \
      -e POSTGRES_USER="$NAME" -e POSTGRES_PASSWORD="$NAME" -e POSTGRES_DB="$NAME" \
      -p "127.0.0.1:$PORT:5432" "$IMAGE" \
      -c fsync=off -c synchronous_commit=off -c full_page_writes=off >/dev/null
  fi
  wait_until_ready
}

admin_sql() {
  docker exec "$CONTAINER" psql -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -U "$NAME" -d postgres -c "$1"
}

reset() {
  start
  admin_sql "DROP DATABASE IF EXISTS $NAME WITH (FORCE)"
  admin_sql "CREATE DATABASE $NAME OWNER $NAME"
}

[ "$#" -eq 1 ] || usage
case "$1" in
  start) start ;;
  reset) reset ;;
  stop) docker stop "$CONTAINER" >/dev/null ;;
  *) usage ;;
esac
