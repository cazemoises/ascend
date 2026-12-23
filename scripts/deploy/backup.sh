#!/usr/bin/env bash
# Copies the production database to a file and proves the file restores.
#
#   scripts/deploy/backup.sh deploy   before a deploy: only the copy
#   scripts/deploy/backup.sh diario   every day: the copy, restored and compared
#
# Keeps the last 14 of each kind, so a day with many deploys doesn't push out
# last week's copy. The workflow's log is public: print no data from it.
set -Eeuo pipefail

kind="${1:?deploy or diario}"
P="${COMPOSE_PROJECT_NAME:-ascend}"
DB="$P-postgres-1"
DIR="${ASCEND_BACKUP_DIR:-$HOME/backups/$P}"
KEEP=14
CHECK="$P-backup-check"
fail() { echo "::error::$*"; exit 1; }

in_db() { docker exec -i "$1" sh -c "$2"; }
# Rows of what can't be lost. These only grow, so the copy must have at least
# what was there right before it.
# shellcheck disable=SC2016
count='psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -qAtc "
  SELECT (SELECT count(*) FROM users), (SELECT count(*) FROM submissions),
         (SELECT count(*) FROM courses), (SELECT count(*) FROM purchases)"'

mkdir -p "$DIR" && chmod 700 "$DIR"
file="$DIR/$kind-$(date +%Y%m%d-%H%M%S).sql.gz"
[ "$kind" = diario ] && before=$(in_db "$DB" "$count")
# shellcheck disable=SC2016
in_db "$DB" 'pg_dump -U "$POSTGRES_USER" --no-owner --no-privileges "$POSTGRES_DB"' | gzip >"$file.part"
mv "$file.part" "$file"

if [ "$kind" = diario ]; then
  trap 'docker rm -f "$CHECK" >/dev/null 2>&1 || true' EXIT
  docker rm -f "$CHECK" >/dev/null 2>&1 || true
  # No network, little memory, gone at the end.
  docker run -d --name "$CHECK" --network none --memory 512m -e POSTGRES_USER=check -e POSTGRES_PASSWORD=check \
    -e POSTGRES_DB=check "$(docker inspect -f '{{.Config.Image}}' "$DB")" >/dev/null
  # Over TCP: while it prepares itself, postgres only answers on the socket.
  for _ in $(seq 60); do docker exec "$CHECK" pg_isready -qh 127.0.0.1 && break; sleep 1; done
  # Silent: an error would print the line it stopped at, with a student's data.
  gunzip -c "$file" 2>/dev/null | in_db "$CHECK" 'psql -U check -d check -q -v ON_ERROR_STOP=1' >/dev/null 2>&1 ||
    { mv "$file" "$file.falhou"; fail "the copy does not restore"; }
  after=$(in_db "$CHECK" "$count")
  IFS='|' read -ra b <<<"$before"; IFS='|' read -ra a <<<"$after"
  for i in "${!b[@]}"; do [ "${a[$i]:-0}" -ge "${b[$i]}" ] || fail "the copy has less than the database"; done
  echo "ok    the copy restores and has everything"
fi

# Copies from before the kinds existed have no prefix and count as deploy.
prune() { find "$DIR" -name '*.sql.gz' "$@" -printf '%T@ %p\n' | sort -rn | tail -n +$((KEEP + 1)) | cut -d' ' -f2- | xargs -r rm --; }
prune -name 'diario-*'
prune ! -name 'diario-*'
echo "ok    $(basename "$file")"

used=$(df --output=pcent "$DIR" | tail -1 | tr -dc 0-9)
[ "$used" -lt 90 ] || fail "the disk is $used% full"
