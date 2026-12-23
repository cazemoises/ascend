# shellcheck shell=bash
# Points every command that follows at staging:
#
#   . scripts/hom/env.sh
#
# Same files and same scripts as production, with another project name: its own
# containers, database and queue. Opened at /#ascend-hom in the portal.
export COMPOSE_PROJECT_NAME=ascend-hom
export COMPOSE_FILE=docker-compose.yml:docker-compose.hom.yml
export ASCEND_PORT=8089
export SANDBOX_TAG=hom
export JUDGE_CONCURRENCY=1
# Inside a private network and thrown away on every reset.
export POSTGRES_USER=ascend POSTGRES_PASSWORD=homologacao POSTGRES_DB=ascend
# Whoever teaches in production may test here; students share the same portal
# login and must not, since a tester can be anyone.
ASCEND_TESTERS=$(docker exec "${ASCEND_SOURCE_DB:-ascend-postgres-1}" sh -c \
  'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "SELECT string_agg(lower(email), chr(44)) FROM users WHERE role = \$\$teacher\$\$"' 2>/dev/null || true)
export ASCEND_TESTERS
