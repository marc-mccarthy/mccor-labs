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
env_file=app.env
state_key=terraform.tfstate
tf_role_arn=arn:aws:iam::150701180133:role/mccorlabs-github-terraform" main

check "a feature branch deploys dev" "env=dev
branch=feat/x
env_file=app.dev.env
state_key=dev/terraform.tfstate
tf_role_arn=arn:aws:iam::150701180133:role/mccorlabs-dev-github-terraform" feat/x

check "a branch named like main deploys dev" "env=dev
branch=main-x
env_file=app.dev.env
state_key=dev/terraform.tfstate
tf_role_arn=arn:aws:iam::150701180133:role/mccorlabs-dev-github-terraform" main-x

check "matching dispatch env on main" "$(bash "$resolve" main)" main prod
check "matching dispatch env on a feature branch" "$(bash "$resolve" feat/x)" feat/x dev
refuses "dispatch env that does not match main" main dev
refuses "dispatch env that does not match a feature branch" feat/x prod
refuses "no branch"
