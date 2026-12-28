#!/usr/bin/env bash
set -euo pipefail
branch="${1:?usage: resolve-env.sh <branch> [env]}"
requested="${2:-}"
account=150701180133

case "$branch" in
  main) env=prod env_file=app.prod.env state_key=terraform.tfstate role=mccorlabs-github-terraform ;;
  develop) env=dev env_file=app.dev.env state_key=dev/terraform.tfstate role=mccorlabs-dev-github-terraform ;;
  *)
    echo "::error::branch $branch does not deploy; only main (prod) and develop (dev) do" >&2
    exit 1
    ;;
esac

if [ -n "$requested" ] && [ "$requested" != "$env" ]; then
  echo "::error::env $requested does not match branch $branch, which deploys $env" >&2
  exit 1
fi

printf 'env=%s\nbranch=%s\nenv_file=%s\nstate_key=%s\ntf_role_arn=arn:aws:iam::%s:role/%s\n' \
  "$env" "$branch" "$env_file" "$state_key" "$account" "$role"
