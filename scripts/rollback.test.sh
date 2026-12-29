#!/usr/bin/env bash
set -euo pipefail
script="$(cd "$(dirname "$0")" && pwd)/rollback.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

fail() {
  echo "FAIL $1" >&2
  exit 1
}

mkdir "$tmp/bin"
cat >"$tmp/bin/gh" <<'GH'
#!/usr/bin/env bash
printf '%s\n' "$*" >>"$GH_LOG"
GH
chmod +x "$tmp/bin/gh"

g() {
  git -C "$tmp/work" -c user.name=t -c user.email=t@example.com -c commit.gpgsign=false "$@"
}

git init --quiet --bare "$tmp/origin.git"
git init --quiet --initial-branch=main "$tmp/work"
g remote add origin "$tmp/origin.git"
g commit --quiet --allow-empty -m one
first=$(g rev-parse HEAD)
g commit --quiet --allow-empty -m two
second=$(g rev-parse HEAD)
g push --quiet origin main
g switch --quiet -c develop "$first"
g commit --quiet --allow-empty -m dev
g push --quiet origin develop
g switch --quiet -c feat/x
g commit --quiet --allow-empty -m stray
stray=$(g rev-parse HEAD)
g push --quiet origin feat/x
g update-ref -d refs/remotes/origin/main
g update-ref -d refs/remotes/origin/develop

run() {
  : >"$tmp/log"
  (cd "$tmp/work" && env PATH="$tmp/bin:$PATH" GH_LOG="$tmp/log" bash "$script" "$@")
}

run main >/dev/null || fail "a rollback of main must start"
[ "$(cat "$tmp/log")" = "workflow run deploy.yml --ref main -f ref=$first" ] ||
  fail "with no commit named, main must redeploy the first parent of its newest commit, fetched from origin; ran: $(cat "$tmp/log")"

run develop "$first" >/dev/null || fail "a rollback of develop to a named commit must start"
[ "$(cat "$tmp/log")" = "workflow run deploy.yml --ref develop -f ref=$first" ] || fail "develop must redeploy the named commit"

run main "${second:0:8}" >/dev/null || fail "a short commit id must be accepted"
[ "$(cat "$tmp/log")" = "workflow run deploy.yml --ref main -f ref=$second" ] || fail "a short commit id must be sent in full"

refuses() {
  local why=$1 message=$2
  shift 2
  if run "$@" >"$tmp/out" 2>&1; then fail "$why"; fi
  grep -qF "$message" "$tmp/out" || fail "$why, saying '$message'; said: $(cat "$tmp/out")"
  [ ! -s "$tmp/log" ] || fail "$why, and start no deploy"
}

refuses "a branch that does not deploy must be refused" 'only main and develop deploy, not feat/x' feat/x
refuses "a commit that is not on the branch must be refused" "$stray is not on main" main "$stray"
refuses "a commit only on the other branch must be refused" "$second is not on develop" develop "$second"
refuses "an unknown commit must be refused" 'deadbeef is not a commit in this repo' main deadbeef
refuses "no branch must be refused" 'usage: rollback.sh'
