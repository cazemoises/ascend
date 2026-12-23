#!/usr/bin/env bash
# Puts a version in production without taking the site down.
#
#   ASCEND_VERSION=<commit> scripts/deploy/deploy.sh
#
# scripts/staging/env.sh, sourced first, makes the same script deploy staging.
#
# The new version comes up next to the one serving. Traffic only moves once
# the new one is healthy; if it never is, it's removed and nothing changes for
# whoever is using the site. Running it with an older version is the rollback.
set -Eeuo pipefail
cd "$(dirname "$0")/../.."

: "${ASCEND_VERSION:?set ASCEND_VERSION to the commit to deploy}"
export ASCEND_VERSION
export ASCEND_REGISTRY="${ASCEND_REGISTRY:-ghcr.io/cazemoises}"
# The containers of the layout before blue/green count as orphans; this script
# retires them itself.
export COMPOSE_IGNORE_ORPHANS=1
# Containers are called <project>-<service>-1.
P="${COMPOSE_PROJECT_NAME:-ascend}"
SANDBOX_TAG="${SANDBOX_TAG:-latest}"
PORT="${ASCEND_PORT:-8088}"
WAIT_S="${ASCEND_WAIT_S:-120}"
BACKUP_DIR="${ASCEND_BACKUP_DIR:-$HOME/backups/$P}"
SANDBOXES="sqlite cpp csharp"

say() { printf '\n==> %s\n' "$*"; }
fail() { echo "::error::$*"; exit 1; }
running() { [ "$(docker inspect -f '{{.State.Running}}' "$1" 2>/dev/null)" = true ]; }

exec 9>"${TMPDIR:-/tmp}/$P-deploy.lock"
flock -n 9 || fail "another deploy is running"

# --- images: everything is on the machine before anything changes ----------
if [ "${ASCEND_PULL:-1}" = 1 ]; then
  say "Fetching images of $ASCEND_VERSION"
  docker compose pull -q api-blue web-blue judge
  docker image inspect caddy:2-alpine >/dev/null 2>&1 || docker compose pull -q gateway
  for s in $SANDBOXES; do
    docker pull -q "$ASCEND_REGISTRY/ascend-sandbox-$s:$ASCEND_VERSION"
    docker tag "$ASCEND_REGISTRY/ascend-sandbox-$s:$ASCEND_VERSION" "ascend-$s:$SANDBOX_TAG"
  done
  # Pulled during a submission, these would count as the student's time.
  for image in python:3.11-alpine node:20-alpine golang:1.26-alpine; do
    docker image inspect "$image" >/dev/null 2>&1 || docker pull -q "$image"
  done
fi

say "Database and queue"
docker compose up -d --no-build --wait --wait-timeout "$WAIT_S" postgres redis

say "Backup"
mkdir -p "$BACKUP_DIR" && chmod 700 "$BACKUP_DIR"
backup="$BACKUP_DIR/$(date +%Y%m%d-%H%M%S).sql.gz"
# shellcheck disable=SC2016 # expanded inside the container
docker compose exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' | gzip >"$backup.part"
mv "$backup.part" "$backup"
find "$BACKUP_DIR" -name '*.sql.gz' -printf '%T@ %p\n' | sort -rn | tail -n +15 | cut -d' ' -f2- | xargs -r rm --
echo "$backup"

# --- the new version, next to the current one ------------------------------
if running "$P-api-blue-1"; then old=blue new=green; else old=green new=blue; fi
say "Starting $new (serving now: $(running "$P-api-$old-1" && echo $old || echo "no color yet"))"

give_up() {
  docker compose logs --tail 60 "api-$new" "web-$new" || true
  docker compose rm -sf "api-$new" "web-$new" >/dev/null 2>&1 || true
  fail "$ASCEND_VERSION did not become healthy; the previous version keeps serving"
}
docker compose rm -sf "api-$new" "web-$new" >/dev/null 2>&1
ask() { docker compose exec -T "$1" wget -qO- "http://127.0.0.1:$2" 2>/dev/null; }
start() { docker compose up -d --no-build --no-deps --wait --wait-timeout "$WAIT_S" "$1"; }

# The api first: it migrates the database and is what usually fails. The
# gateway sends traffic to a container as soon as it's healthy.
start "api-$new" || give_up
ask "api-$new" 8080/readyz | grep -q "\"$ASCEND_VERSION\"" || give_up
start "web-$new" || give_up
ask "web-$new" 80/ascend/ | grep -q '<div id="root">' || give_up

# --- gateway ---------------------------------------------------------------
say "Gateway"
# Compose would replace the gateway whenever its definition changes, and that
# is the one thing that takes the site down. It has to be asked for.
recreate=--no-recreate
if [ "${ASCEND_RECREATE_GATEWAY:-0}" = 1 ]; then recreate=--force-recreate; fi
if running "$P-gateway-1" && [ "$recreate" = --no-recreate ]; then
  has=$(docker inspect -f '{{index .Config.Labels "com.docker.compose.config-hash"}}' "$P-gateway-1")
  wants=$(docker compose config --hash gateway | cut -d' ' -f2)
  [ "$has" = "$wants" ] || echo "::warning::the gateway changed in docker-compose.yml and was left as it is; outside class hours, run the deploy with recreate_gateway"
fi
docker compose up -d --no-build --no-deps "$recreate" --wait --wait-timeout "$WAIT_S" gateway
docker compose exec -T gateway caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile 2>/dev/null ||
  fail "the gateway refused docker/gateway/Caddyfile and keeps the previous one"
via_gateway() { curl -fsS -m 5 "http://127.0.0.1:$PORT/readyz" | grep -q '"ready"' && curl -fsS -m 5 -o /dev/null "http://127.0.0.1:$PORT/ascend/"; }
via_gateway || fail "the gateway is not answering"

scripts/deploy/probe.sh "http://127.0.0.1:$PORT" &
probe=$!
trap 'kill "$probe" 2>/dev/null || true' EXIT

# First time only: retire the single-color containers. They are stopped, not
# removed, until the gateway proves it answers under their names.
if running ascend-api-1 || running ascend-web-1; then
  say "Moving from the old layout"
  docker stop ascend-web-1 ascend-api-1 >/dev/null
  if docker compose exec -T gateway wget -qO- http://ascend-web-1/ascend/ >/dev/null &&
    docker compose exec -T gateway wget -qO- http://ascend-api-1:8080/readyz >/dev/null; then
    docker rm ascend-web-1 ascend-api-1 >/dev/null
  else
    docker start ascend-api-1 ascend-web-1 >/dev/null
    fail "the gateway doesn't answer as ascend-web-1/ascend-api-1; old containers are back"
  fi
fi

# --- retire the old color --------------------------------------------------
if running "$P-api-$old-1" || running "$P-web-$old-1"; then
  say "Retiring $old"
  # The api announces it's leaving when it gets the signal; nginx can't.
  docker compose exec -T "web-$old" touch /tmp/draining || true
  sleep 4
  docker compose stop "web-$old" "api-$old"
  docker compose rm -f "web-$old" "api-$old" >/dev/null
fi
via_gateway || fail "the site stopped answering after retiring $old"

# Waits for the submissions being judged; new ones queue up meanwhile.
say "Judge"
docker compose up -d --no-build --no-deps judge
sleep 3
running "$P-judge-1" || { docker compose logs --tail 40 judge; fail "judge did not stay up"; }

kill "$probe" 2>/dev/null || true
wait "$probe" || true

say "Cleaning up images older than the last 3 versions"
docker images --format '{{.Repository}}' | grep "^$ASCEND_REGISTRY/ascend-" | sort -u | while read -r repo; do
  docker images "$repo" --format '{{.Repository}}:{{.Tag}}' | tail -n +4 | grep -v ":$ASCEND_VERSION$" | xargs -r docker rmi >/dev/null 2>&1 || true
done
docker image prune -f >/dev/null

say "$ASCEND_VERSION is live ($new)"
