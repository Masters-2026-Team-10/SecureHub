#!/usr/bin/env bash
# Fetch pinned, read-only design reference repositories into .local/references/.
# They are gitignored, never imported by the web build, and listed in
# docs/design-docs/frontend/resource-catalogue.md with their licences.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
dest="$root/.local/references"
mkdir -p "$dest"

# name|repository|commit|sparse paths (optional, space separated)
references=(
  "cloudscape-demos|https://github.com/cloudscape-design/demos|f206c5f63abdfff42c20d082eb22ebf367c0a5f5|"
  "aria-practices|https://github.com/w3c/aria-practices|0f765e4dc33e966026114ac12a8380db1de3b787|content/patterns"
  "radix-colors|https://github.com/radix-ui/colors|dbdb85470547c7d34b9001f48fddb08ded335979|"
  "sarif-web-component|https://github.com/microsoft/sarif-web-component|e02776b2c00d9b04ebbdd09ca7b997536339e947|"
)

for entry in "${references[@]}"; do
  IFS="|" read -r name url commit paths <<<"$entry"
  target="$dest/$name"
  if [ -d "$target/.git" ] && [ "$(git -C "$target" rev-parse HEAD)" = "$commit" ]; then
    echo "up to date: $name @ ${commit:0:12}"
    continue
  fi
  rm -rf "$target"
  git init -q "$target"
  git -C "$target" remote add origin "$url"
  if [ -n "$paths" ]; then
    git -C "$target" sparse-checkout set $paths
  fi
  git -C "$target" fetch -q --depth 1 --filter=blob:none origin "$commit"
  git -C "$target" checkout -q FETCH_HEAD
  echo "fetched: $name @ ${commit:0:12}"
done
