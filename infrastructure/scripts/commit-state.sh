#!/bin/sh
# Commits an environment's encrypted OpenTofu state (<environment>.tfstate) to
# the tfstate branch checkout in the current directory. Refuses a state file
# that is not encrypted.
#
# Usage: commit-state.sh <environment> <operation>
set -eu

environment=$1
operation=$2
state_file="$environment.tfstate"

[ -f "$state_file" ] || { echo "No state file written"; exit 0; }
if ! grep -q '"encrypted_data"' "$state_file"; then
  echo "::error::$state_file is not encrypted; refusing to commit it"
  exit 1
fi

git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git add "$state_file"
if git diff --cached --quiet; then
  echo "State unchanged"
  exit 0
fi
git commit -q -m "state: $environment $operation from $(echo "$GITHUB_SHA" | cut -c1-12) (run $GITHUB_RUN_ID)"
git push -q origin HEAD:tfstate
