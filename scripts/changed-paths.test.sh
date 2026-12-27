#!/usr/bin/env bash
set -euo pipefail
script="$(dirname "$0")/changed-paths.sh"

check() {
  local name=$1 expected=$2 files=$3
  local got
  got=$(printf '%s' "$files" | bash "$script")
  if [ "$got" != "$expected" ]; then
    printf 'FAIL %s:\nexpected:\n%s\ngot:\n%s\n' "$name" "$expected" "$got" >&2
    exit 1
  fi
}

check "no files change nothing" "code=false
infra=false" ""

check "markdown and docs are not code" "code=false
infra=false" "README.md
docs/plans/a.md
docs/ui-references/shot.png
app/web/NOTES.md
"

check "a web source file is code only" "code=true
infra=false" "app/web/src/lib/env.ts
"

check "one code file among docs still counts" "code=true
infra=false" "README.md
app/web/src/lib/env.ts
"

check "a file whose name only contains md is code" "code=true
infra=false" "app/web/src/cmd.ts
"

check "a file whose folder only starts with docs is code" "code=true
infra=false" "docs-site/index.ts
"

for path in infra/main.tf infra/modules/mail/main.tf scripts/plan-guard.sh scripts/plan-guard.test.sh \
  scripts/resolve-env.sh scripts/with-env.test.sh scripts/app-env.test.sh scripts/changed-paths.sh \
  app.prod.env app.dev.env .github/workflows/ci.yml .github/workflows/deploy.yml app/api/package.json app/api/scripts/build.mjs \
  .trivyignore.yaml .node-version .mise.toml; do
  check "$path is infra" "code=true
infra=true" "$path
"
done

for path in app/api/src/contact.ts app/web/package.json scripts/recon-reference-sites.mjs \
  .github/workflows/eval.yml app.prod.env.bak xinfra/main.tf app/api/scripts-old/x.mjs; do
  check "$path is not infra" "code=true
infra=false" "$path
"
done

check "a last line without a newline is read" "code=true
infra=true" "README.md
infra/main.tf"

check "infra docs alone are neither" "code=false
infra=false" "infra/README.md
"
