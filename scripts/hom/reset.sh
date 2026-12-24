#!/usr/bin/env bash
# Puts staging back to the known test data (scripts/hom/seed.sql).
#
#   scripts/hom/reset.sh [--if-empty]
#
# Challenges, design cases and courses come from production. People never do:
# only the tables listed below are read there, and none of them has any.
set -Eeuo pipefail
cd "$(dirname "$0")/../.."
# shellcheck source=scripts/hom/env.sh
. scripts/hom/env.sh
export COMPOSE_IGNORE_ORPHANS=1

CONTENT="challenge_groups challenge_collections challenges test_cases design_cases courses course_lessons course_lesson_items"
SOURCE="${ASCEND_SOURCE_DB:-ascend-postgres-1}"

say() { printf '\n==> %s\n' "$*"; }
db() { docker compose exec -T postgres psql -qX -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" "$@"; }

if [ "${1:-}" = --if-empty ] && [ "$(db -d "$POSTGRES_DB" -Atc 'SELECT count(*) > 0 FROM users')" = t ]; then
  echo "staging already has data; run without --if-empty to start over"
  # "Expires today" was true on the day of the last reset.
  db -d "$POSTGRES_DB" -c "
    UPDATE class_members m SET expires_on = (now() AT TIME ZONE 'America/Sao_Paulo')::date + v.days
      FROM (VALUES ('assinante', 20), ('vence-hoje', 0), ('vencido-ontem', -1)) AS v(name, days), classes k
     WHERE m.email = v.name || '@example.com' AND k.id = m.class_id AND k.name = 'Compradores: Teste: curso por assinatura'"
  exit 0
fi

color=blue
[ "$(docker inspect -f '{{.State.Running}}' ascend-hom-api-green-1 2>/dev/null)" = true ] && color=green

say "Reading the content of production"
dump=$(mktemp)
trap 'rm -f "$dump"' EXIT
tables=()
for t in $CONTENT schema_migrations; do tables+=(-t "public.$t"); done
{
  # The schema of everything, then only the rows of the tables above.
  # shellcheck disable=SC2016 # expanded inside the container
  docker exec "$SOURCE" sh -c 'pg_dump -U "$POSTGRES_USER" --schema-only --no-owner --no-privileges "$POSTGRES_DB"'
  # shellcheck disable=SC2016
  docker exec "$SOURCE" sh -c 'pg_dump -U "$POSTGRES_USER" --data-only --disable-triggers "$@" "$POSTGRES_DB"' _ "${tables[@]}"
} >"$dump"

say "Starting over"
docker compose stop judge "api-$color"
docker compose exec -T redis redis-cli FLUSHALL >/dev/null
db -d postgres -c "DROP DATABASE IF EXISTS $POSTGRES_DB WITH (FORCE)" -c "CREATE DATABASE $POSTGRES_DB"
db -d "$POSTGRES_DB" <"$dump" >/dev/null

# The api applies the migrations production doesn't have yet, on top of
# production's schema: the same thing the next production deploy will do.
say "Migrating"
docker compose start "api-$color"
for _ in $(seq 60); do
  docker compose exec -T "api-$color" wget -qO- http://127.0.0.1:8080/readyz >/dev/null 2>&1 && break
  sleep 1
done
docker compose exec -T "api-$color" wget -qO- http://127.0.0.1:8080/readyz >/dev/null || {
  docker compose logs --tail 40 "api-$color"
  echo "::error::the api did not start on production's schema"
  exit 1
}

say "Test people and courses"
db -d "$POSTGRES_DB" <scripts/hom/seed.sql
docker compose start judge
say "Staging is ready"
