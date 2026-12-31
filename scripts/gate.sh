#!/usr/bin/env bash
set -euo pipefail
export PATH=${MISE_DATA_DIR:-$HOME/.local/share/mise}/shims:$PATH

step() {
  printf '\n== %s\n' "$1" >&2
  shift
  "$@"
}

script_tests() {
  local t
  for t in scripts/*.test.sh infra/tests/publish-guard.test.sh .github/scripts/eval-cap.test.sh; do
    bash "$t"
  done
}

fake_settings() {
  NEXT_PUBLIC_SITE_URL=https://example.com \
    NEXT_PUBLIC_BOOKING_URL=https://booking.example.com/ci \
    NEXT_PUBLIC_CONTACT_ENDPOINT=/api/contact \
    LAB_EVALS_DIR=tests/fixtures/evals \
    "$@"
}

validate_infra() {
  local dir
  for dir in infra infra/bootstrap; do
    terraform -chdir="$dir" init -backend=false -input=false
    terraform -chdir="$dir" validate
  done
}

lint_infra() {
  tflint --chdir=infra --init
  tflint --chdir=infra
  tflint --chdir=infra/bootstrap --config="$PWD/infra/.tflint.hcl"
}

test_infra() {
  local dir
  for dir in infra infra/bootstrap infra/modules/static_site infra/modules/lab_api infra/modules/mail infra/modules/certificate; do
    terraform -chdir="$dir" init -backend=false -input=false >/dev/null
    terraform -chdir="$dir" test
  done
}

paths=$(git diff --name-only --no-renames origin/develop HEAD | bash scripts/changed-paths.sh)

step "Secret scan of the new commits" gitleaks git --log-opts="origin/develop..HEAD" --redact --no-banner

if grep -qx 'code=true' <<<"$paths"; then
  step "Install" pnpm install --frozen-lockfile --ignore-scripts
  step "Format, lint, types, unit tests" pnpm check
  step "Script tests" script_tests
  step "Playwright browser" pnpm -F web exec playwright install chromium
  step "Build" fake_settings pnpm build:raw
  step "End-to-end, accessibility, budgets" fake_settings pnpm test:e2e
  step "Build with the live lab" fake_settings env NEXT_PUBLIC_LAB_LIVE=1 pnpm build:raw
  step "Live lab end-to-end" fake_settings env NEXT_PUBLIC_LAB_LIVE=1 pnpm -F web exec playwright test tests/e2e/lab-live.spec.ts
fi

if grep -qx 'infra=true' <<<"$paths"; then
  step "Terraform format" terraform fmt -check -recursive infra
  step "API packages" pnpm -F api build
  step "Terraform validate" validate_infra
  step "tflint" lint_infra
  step "Infra misconfiguration scan" trivy config --ignorefile .trivyignore.yaml --exit-code 1 --severity HIGH,CRITICAL infra
  step "Terraform tests" test_infra
fi
