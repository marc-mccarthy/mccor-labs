#!/usr/bin/env bash
set -euo pipefail
site="https://${DOMAIN_NAME:?DOMAIN_NAME is not set}"
attempts="${SMOKE_ATTEMPTS:-30}"
pause="${SMOKE_PAUSE:-10}"
password=''
if [ "${APP_ENV:-prod}" = dev ]; then password="${DEV_DOMAIN_PASSWORD:?DEV_DOMAIN_PASSWORD is not set}"; fi

fail() {
  echo "::error::$1" >&2
  exit 1
}

header=$(mktemp)
trap 'rm -f "$header"' EXIT
auth=()
if [ -n "$password" ]; then
  token=$(printf 'dev:%s' "$password" | base64 | tr -d '\n')
  if [ -n "${GITHUB_ACTIONS:-}" ]; then
    echo "::add-mask::$password"
    echo "::add-mask::$token"
  fi
  printf 'Authorization: Basic %s\n' "$token" >"$header"
  auth=(-H "@$header")
fi

code() {
  curl -sS --max-time 20 -o /dev/null -w '%{http_code}' "$@" || true
}

fetch() {
  curl -fsS ${auth[@]+"${auth[@]}"} --max-time 20 "$@"
}

home=000
for attempt in $(seq 1 "$attempts"); do
  home=$(code ${auth[@]+"${auth[@]}"} "$site/")
  [ "$home" = 200 ] && break
  [ "$attempt" = "$attempts" ] || sleep "$pause"
done
[ "$home" = 200 ] || fail "$site/ returned $home, not 200"

fetch "$site/robots.txt" | grep -qF "Sitemap: $site/sitemap.xml" ||
  fail "$site/robots.txt does not name $site/sitemap.xml"

font=$(fetch "$site/" | grep -oE '/fonts/[^"]+\.woff2' | head -n 1 || true)
[ -n "$font" ] || fail "$site/ references no font"
fetch -I "$site$font" | grep -i '^cache-control:' | grep -q immutable ||
  fail "$site$font is not served immutable"

status=$(fetch "$site/status") || fail "$site/status did not answer"
jq -e '.ok == true' >/dev/null 2>&1 <<<"$status" || fail "$site/status is not ok: $status"

if [ -n "$password" ]; then
  page=$(code "$site/")
  api=$(code -X POST "$site/api/feedback")
  open=$(code "$site/status")
  [ "$page" = 401 ] || fail "$site/ without the password returned $page, not 401"
  [ "$api" = 401 ] || fail "POST $site/api/feedback without the password returned $api, not 401"
  [ "$open" = 401 ] || fail "$site/status without the password returned $open, not 401"
fi
