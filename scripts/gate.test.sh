#!/usr/bin/env bash
set -euo pipefail
gate="$(cd "$(dirname "$0")" && pwd)/gate.sh"
changed="$(dirname "$gate")/changed-paths.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
shims="$tmp/home/.local/share/mise/shims"
mkdir -p "$shims" "$tmp/repo/scripts" "$tmp/repo/infra/tests" "$tmp/repo/.github/scripts" "$tmp/repo/docs"
for tool in gitleaks pnpm terraform tflint trivy; do
  cat >"$shims/$tool" <<'STUB'
#!/usr/bin/env bash
line="$(basename "$0") $*${NEXT_PUBLIC_LAB_LIVE:+ [live]}"
printf '%s\n' "$line" >>"$CALLS"
[ -z "${FAIL_ON:-}" ] || [[ "$line" != *"$FAIL_ON"* ]]
STUB
  chmod +x "$shims/$tool"
done

repo="$tmp/repo"
git_t() { git -C "$repo" -c user.name=t -c user.email=t@example.com -c commit.gpgsign=false -c core.hooksPath=/dev/null "$@"; }
cp "$changed" "$repo/scripts/"
for t in scripts/one.test.sh infra/tests/publish-guard.test.sh .github/scripts/eval-cap.test.sh; do
  printf 'echo "script %s" >>"$CALLS"\n' "$t" >"$repo/$t"
done
git_t init -q
git_t add .
git_t commit -qm base
git_t update-ref refs/remotes/origin/develop HEAD

run() {
  local file=$1
  git_t reset -q --hard origin/develop
  mkdir -p "$repo/$(dirname "$file")"
  echo change >"$repo/$file"
  git_t add "$file"
  git_t commit -qm change
  : >"$tmp/calls"
  code=0
  (cd "$repo" && HOME="$tmp/home" MISE_DATA_DIR= CALLS="$tmp/calls" FAIL_ON="${2:-}" bash "$gate" >/dev/null 2>&1) || code=$?
}

expect() {
  if [ "$2" != "$3" ]; then
    printf 'FAIL %s:\nexpected:\n%s\ngot:\n%s\n' "$1" "$3" "$2" >&2
    exit 1
  fi
}
has() { grep -qF -- "$2" "$tmp/calls" || { echo "FAIL $1: never ran '$2'" >&2; exit 1; }; }
hasnt() { ! grep -qF -- "$2" "$tmp/calls" || { echo "FAIL $1: ran '$2'" >&2; exit 1; }; }

scan='gitleaks git --log-opts=origin/develop..HEAD --redact --no-banner'

run docs/note.md
expect "docs run the secret scan alone" "$code:$(cat "$tmp/calls")" "0:$scan"

run app/web/src/a.ts
expect "a code change passes" "$code" 0
expect "the secret scan comes first" "$(head -1 "$tmp/calls")" "$scan"
for want in 'pnpm install --frozen-lockfile' 'pnpm check' 'script scripts/one.test.sh' \
  'script infra/tests/publish-guard.test.sh' 'script .github/scripts/eval-cap.test.sh' \
  'pnpm build:raw' 'pnpm test:e2e' 'pnpm build:raw [live]' 'lab-live.spec.ts [live]'; do
  has "a code change" "$want"
done
hasnt "a code change" terraform

run infra/main.tf
expect "an infra change passes" "$code" 0
for want in 'pnpm check' 'terraform fmt -check -recursive infra' 'pnpm -F api build' \
  'terraform -chdir=infra validate' 'terraform -chdir=infra/bootstrap validate' 'tflint --chdir=infra/bootstrap' \
  'trivy config' 'terraform -chdir=infra/modules/static_site test' 'terraform -chdir=infra/modules/certificate test'; do
  has "an infra change" "$want"
done

for failing in 'gitleaks' 'pnpm install' 'pnpm check' 'playwright install' 'pnpm build:raw' 'pnpm test:e2e' 'pnpm build:raw [live]' \
  'lab-live' 'terraform fmt' 'pnpm -F api build' 'infra init' 'infra validate' 'bootstrap validate' 'tflint --chdir=infra --init' \
  'tflint --chdir=infra/bootstrap' 'trivy' 'chdir=infra test' 'static_site test' 'certificate test'; do
  run infra/main.tf "$failing"
  [ "$code" != 0 ] || { echo "FAIL the gate passed although '$failing' failed" >&2; exit 1; }
  [[ "$(tail -1 "$tmp/calls")" == *"$failing"* ]] || { echo "FAIL the gate went on after '$failing' failed" >&2; exit 1; }
done

echo 'exit 1' >"$repo/scripts/one.test.sh"
git_t commit -qam "a failing script test"
git_t update-ref refs/remotes/origin/develop HEAD
run app/web/src/a.ts
[ "$code" != 0 ] || { echo "FAIL the gate passed although a script test failed" >&2; exit 1; }
hasnt "a failing script test" 'pnpm test:e2e'
