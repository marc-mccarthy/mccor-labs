#!/usr/bin/env bash
set -euo pipefail
code=false
infra=false

while IFS= read -r path || [ -n "$path" ]; do
  case "$path" in
    "" | *.md | docs/*) continue ;;
  esac
  code=true
  case "$path" in
    infra/* | scripts/plan-guard* | scripts/resolve-env* | scripts/with-env* | scripts/app-env* | scripts/changed-paths* | \
      app.prod.env | app.dev.env | .github/workflows/ci.yml | .github/workflows/deploy.yml | \
      app/api/package.json | app/api/scripts/* | \
      .trivyignore.yaml | .node-version | .mise.toml)
      infra=true
      ;;
  esac
done

printf 'code=%s\ninfra=%s\n' "$code" "$infra"
