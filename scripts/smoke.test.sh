#!/usr/bin/env bash
set -euo pipefail
script="$(cd "$(dirname "$0")" && pwd)/smoke.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
token=$(printf 'dev:pw-123' | base64 | tr -d '\n')

cat >"$tmp/curl" <<'CURL'
#!/usr/bin/env bash
set -euo pipefail
auth=no method=GET head=no fmt='' strict=no url=''
while [ "$#" -gt 0 ]; do
  case $1 in
    -H)
      [ "$(cat "${2#@}")" = "Authorization: Basic $WANT_TOKEN" ] && auth=yes
      shift
      ;;
    -X)
      method=$2
      shift
      ;;
    -w)
      fmt=$2
      shift
      ;;
    -o | --max-time) shift ;;
    -I) head=yes ;;
    -fsS) strict=yes ;;
    -sS) ;;
    *) url=$1 ;;
  esac
  shift
done
echo "$auth $method $url" >>"$CURL_LOG"
path=${url#https://"$HOST"}
status=200 body=''
case "$method $path" in
  'GET /')
    if [ -s "$HOME_CODES" ]; then
      status=$(head -n 1 "$HOME_CODES")
      sed -i.bak 1d "$HOME_CODES"
    fi
    body=$HOME_BODY
    ;;
  'GET /robots.txt') body=$ROBOTS ;;
  'GET /fonts/'*) body="cache-control: $FONT_CACHE" ;;
  'GET /status')
    status=$STATUS_CODE
    body=$STATUS_BODY
    ;;
  'POST /api/feedback') status=202 ;;
  *) status=404 ;;
esac
if [ "$LOCKED" = yes ] && [ "$auth" = no ]; then
  case " $OPEN " in
    *" $method $path "*) ;;
    *) status=401 body='' ;;
  esac
fi
if [ -n "$fmt" ]; then
  printf '%s' "$status"
  exit 0
fi
if [ "$strict" = yes ] && [ "$status" -ge 400 ]; then exit 22; fi
if [ "$head" = yes ] || [ -n "$body" ]; then printf '%s\n' "$body"; fi
CURL
chmod +x "$tmp/curl"
mkdir "$tmp/t"

run() {
  : >"$tmp/log"
  : >"$tmp/codes"
  [ -z "${codes:-}" ] || printf '%s\n' $codes >"$tmp/codes"
  env PATH="$tmp:$PATH" TMPDIR="$tmp/t" CURL_LOG="$tmp/log" HOME_CODES="$tmp/codes" WANT_TOKEN="$token" \
    HOST=example.com DOMAIN_NAME=example.com SMOKE_ATTEMPTS=3 SMOKE_PAUSE=0 \
    HOME_BODY='<link href="/fonts/a.0123abcd.woff2"><link href="/fonts/b.89abcdef.woff2">' \
    ROBOTS='Sitemap: https://example.com/sitemap.xml' \
    FONT_CACHE='public, max-age=31536000, immutable' \
    STATUS_CODE=200 STATUS_BODY='{"ok":true,"stores":{"dynamodb":"ok"},"jobs":{"digest":null}}' \
    LOCKED=no OPEN='' APP_ENV='' DEV_DOMAIN_PASSWORD='' GITHUB_ACTIONS='' \
    "$@" bash "$script"
}

fail() {
  echo "FAIL $1" >&2
  exit 1
}

passes() {
  local why=$1
  shift
  run "$@" >"$tmp/out" 2>&1 || fail "$why: $(cat "$tmp/out")"
}

refuses() {
  local why=$1 message=$2
  shift 2
  if run "$@" >"$tmp/out" 2>&1; then fail "$why"; fi
  grep -qF "::error::$message" "$tmp/out" || fail "$why, saying '$message'; said: $(cat "$tmp/out")"
}

passes "a healthy open site must pass"
[ "$(grep -c . "$tmp/log")" = 5 ] || fail "an open site takes five requests, no more"
grep -qx 'no GET https://example.com/fonts/a.0123abcd.woff2' "$tmp/log" || fail "the first font on the page must be the one checked"
grep -qx 'no GET https://example.com/status' "$tmp/log" || fail "the status call must be read"
if grep -q '^yes' "$tmp/log"; then fail "an open site must send no password"; fi

codes='503 503 200' passes "a site that comes up on the last attempt must pass"
[ "$(grep -cx 'no GET https://example.com/' "$tmp/log")" = 4 ] || fail "the home page must be retried until it answers 200"

codes='503 503 503 200' refuses "a site still down after every attempt must fail" 'https://example.com/ returned 503, not 200'
[ "$(grep -c . "$tmp/log")" = 3 ] || fail "the check must stop after SMOKE_ATTEMPTS tries"

refuses "a robots.txt for another site must fail" 'https://example.com/robots.txt does not name https://example.com/sitemap.xml' \
  ROBOTS='Sitemap: https://other.example.com/sitemap.xml'
refuses "a page with no font must fail" 'https://example.com/ references no font' HOME_BODY='<p>hello</p>'
refuses "a font without immutable caching must fail" 'https://example.com/fonts/a.0123abcd.woff2 is not served immutable' \
  FONT_CACHE='public, max-age=86400'
refuses "a status call that errors must fail" 'https://example.com/status did not answer' STATUS_CODE=503
refuses "a status that is not ok must fail" 'https://example.com/status is not ok: {"ok":false}' STATUS_BODY='{"ok":false}'
refuses "a status that is not JSON must fail" 'https://example.com/status is not ok: <html>' STATUS_BODY='<html>'
refuses "a status with a text ok must fail" 'https://example.com/status is not ok: {"ok":"true"}' STATUS_BODY='{"ok":"true"}'

if run DOMAIN_NAME= >"$tmp/out" 2>&1; then fail "a missing DOMAIN_NAME must fail"; fi
grep -q 'DOMAIN_NAME is not set' "$tmp/out" || fail "a missing DOMAIN_NAME must be named"

dev=(HOST=dev.example.com DOMAIN_NAME=dev.example.com ROBOTS='Sitemap: https://dev.example.com/sitemap.xml' LOCKED=yes APP_ENV=dev DEV_DOMAIN_PASSWORD=pw-123)

passes "a healthy locked site must pass with its password" "${dev[@]}"
[ "$(grep -c '^yes' "$tmp/log")" = 5 ] || fail "every content request to a locked site must carry the password"
[ "$(grep -c '^no' "$tmp/log")" = 3 ] || fail "a locked site must be asked three times without the password"
grep -qx 'no POST https://dev.example.com/api/feedback' "$tmp/log" || fail "the API must be tried without the password"
if grep -q '::add-mask::' "$tmp/out"; then fail "mask commands are only for GitHub Actions"; fi

passes "in GitHub Actions the password and its token must be masked" "${dev[@]}" GITHUB_ACTIONS=true
grep -qx '::add-mask::pw-123' "$tmp/out" || fail "the password must be masked"
grep -qx "::add-mask::$token" "$tmp/out" || fail "the token must be masked"

refuses "a wrong password must fail" 'https://dev.example.com/ returned 401, not 200' "${dev[@]}" DEV_DOMAIN_PASSWORD=wrong
refuses "a locked site whose pages are open must fail" 'https://dev.example.com/ without the password returned 200, not 401' \
  "${dev[@]}" OPEN='GET /'
refuses "a locked site whose API is open must fail" 'POST https://dev.example.com/api/feedback without the password returned 202, not 401' \
  "${dev[@]}" OPEN='POST /api/feedback'
refuses "a locked site whose status is open must fail" 'https://dev.example.com/status without the password returned 200, not 401' \
  "${dev[@]}" OPEN='GET /status'

if run "${dev[@]}" DEV_DOMAIN_PASSWORD= >"$tmp/out" 2>&1; then fail "dev without its password must fail"; fi
grep -q 'DEV_DOMAIN_PASSWORD is not set' "$tmp/out" || fail "the missing password must be named"

for target in prod ''; do
  passes "prod must send no password even when it is handed one (APP_ENV='$target')" APP_ENV="$target" DEV_DOMAIN_PASSWORD=pw-123
  if grep -q '^yes' "$tmp/log"; then fail "prod must send no password"; fi
  [ "$(grep -c . "$tmp/log")" = 5 ] || fail "prod must not be asked without a password"
done

[ -z "$(ls -A "$tmp/t")" ] || fail "the password header file must be removed"
