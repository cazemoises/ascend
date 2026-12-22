#!/usr/bin/env bash
# Visits the site ten times a second until told to stop, then says how many
# visits failed. Shows whether a deploy really was invisible.
set -u
base=$1 total=0 failed=0
report() {
  echo "availability during the deploy: $total visits, $failed failed"
  [ "$failed" = 0 ] || echo "::warning::$failed of $total visits failed during the deploy"
  exit 0
}
trap report TERM INT
while :; do
  for path in /ascend/ /healthz; do
    code=$(curl -s -m 5 -o /dev/null -w '%{http_code}' "$base$path")
    total=$((total + 1))
    if [ "$code" != 200 ]; then
      failed=$((failed + 1))
      echo "$(date +%T) $path -> $code"
    fi
  done
  sleep 0.1
done
