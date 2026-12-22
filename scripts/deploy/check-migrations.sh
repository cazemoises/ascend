#!/usr/bin/env bash
# During a deploy the previous version still runs on the already migrated
# database, and a rollback does the same for longer. A migration that takes
# away something that version uses breaks the site even with zero-downtime
# deploys, so those need a second step.
#
#   scripts/deploy/check-migrations.sh [base ref]   (default: origin/main)
#
# To remove something no running version uses any more, say so in the file:
#   -- contract: unused since <commit>
set -euo pipefail
cd "$(dirname "$0")/../.."
base="${1:-origin/main}"
risky='DROP[[:space:]]+(TABLE|COLUMN)|RENAME[[:space:]]+(TO|COLUMN)|ALTER[[:space:]]+COLUMN[[:space:]]+[^;]*TYPE|SET[[:space:]]+NOT[[:space:]]+NULL'
status=0
while read -r file; do
  if [ -z "$file" ]; then continue; fi
  if grep -qiE '^-- contract: ' "$file"; then continue; fi
  if hits=$(sed 's/--.*//' "$file" | grep -niE "$risky"); then
    echo "::error file=$file::the running version may still use this; see docs/deploy.md"
    echo "$hits"
    status=1
  fi
done < <(git diff --name-only --diff-filter=A "$base"...HEAD -- 'migrations/*.up.sql')
if git diff --name-only --diff-filter=MD "$base"...HEAD -- 'migrations/*.sql' | grep .; then
  echo "::error::migrations already published can't change; write a new one"
  status=1
fi
exit $status
