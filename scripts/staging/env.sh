# shellcheck shell=bash
# Points every command that follows at staging:
#
#   . scripts/staging/env.sh
#
# Same files and same scripts as production, with another project name: its own
# containers, database, queue and network. Listens only on the machine itself.
export COMPOSE_PROJECT_NAME=ascend-staging
export COMPOSE_FILE=docker-compose.yml:docker-compose.staging.yml
export ASCEND_PORT=8089
export ASCEND_EDGE_NETWORK=ascend-staging-edge
export SANDBOX_TAG=staging
export JUDGE_CONCURRENCY=1
# Inside a private network and thrown away on every reset.
export POSTGRES_USER=ascend POSTGRES_PASSWORD=homologacao POSTGRES_DB=ascend
docker network inspect "$ASCEND_EDGE_NETWORK" >/dev/null 2>&1 || docker network create "$ASCEND_EDGE_NETWORK" >/dev/null
