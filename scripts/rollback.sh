#!/usr/bin/env bash
set -euo pipefail
branch="${1:?usage: rollback.sh <main|develop> [sha]}"
sha="${2:-}"

case "$branch" in
  main | develop) ;;
  *)
    echo "rollback.sh: only main and develop deploy, not $branch" >&2
    exit 1
    ;;
esac

git fetch --quiet origin "$branch"
sha=$(git rev-parse --verify --quiet "${sha:-origin/$branch^1}^{commit}") || {
  echo "rollback.sh: ${2:-the commit before the newest on $branch} is not a commit in this repo" >&2
  exit 1
}
if ! git merge-base --is-ancestor "$sha" "origin/$branch"; then
  echo "rollback.sh: $sha is not on $branch" >&2
  exit 1
fi

echo "Deploying $sha to $branch again"
gh workflow run deploy.yml --ref "$branch" -f "ref=$sha"
