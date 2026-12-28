#!/usr/bin/env bash
set -euo pipefail
resolve="$(dirname "$0")/resolve-env.sh"

check() {
  local name=$1 expected=$2
  shift 2
  local got
  got=$(bash "$resolve" "$@")
  if [ "$got" != "$expected" ]; then
    printf 'FAIL %s:\nexpected:\n%s\ngot:\n%s\n' "$name" "$expected" "$got" >&2
    exit 1
  fi
}

refuses() {
  local name=$1
  shift
  if bash "$resolve" "$@" >/dev/null 2>&1; then
    echo "FAIL $name: expected a refusal" >&2
    exit 1
  fi
}

check "main deploys prod" "env=prod
branch=main
env_file=app.prod.env
state_key=terraform.tfstate
tf_role_arn=arn:aws:iam::150701180133:role/mccorlabs-github-terraform" main

check "develop deploys dev" "env=dev
branch=develop
env_file=app.dev.env
state_key=dev/terraform.tfstate
tf_role_arn=arn:aws:iam::150701180133:role/mccorlabs-dev-github-terraform" develop

check "matching dispatch env on main" "$(bash "$resolve" main)" main prod
check "matching dispatch env on develop" "$(bash "$resolve" develop)" develop dev
refuses "a feature branch does not deploy" feat/x
refuses "a branch named like main does not deploy" main-x
refuses "a branch named like develop does not deploy" develop-x
refuses "dispatch env that does not match main" main dev
refuses "dispatch env that does not match develop" develop prod
refuses "no branch"
