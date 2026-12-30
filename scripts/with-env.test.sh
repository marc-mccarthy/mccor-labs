#!/usr/bin/env bash
set -euo pipefail
script="$(cd "$(dirname "$0")" && pwd)/with-env.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

cat >"$tmp/op" <<'OP'
#!/usr/bin/env bash
set -euo pipefail
for arg in "$@"; do
  case $arg in
    --env-file=*) basename "${arg#--env-file=}" >"$OP_LOG" ;;
    --no-masking) : >"$OP_LOG.nomask" ;;
  esac
done
while [ "$1" != "--" ]; do shift; done
shift
export DOMAIN_NAME=dev.example.com AWS_ACCESS_KEY_ID=key AWS_SECRET_ACCESS_KEY=secret TF_VAR_NAME=t TF_VAR_DEV_DOMAIN_PASSWORD=pw DEV_DOMAIN_PASSWORD=pw NEXT_PUBLIC_GA_ID=G-TEST
exec "$@"
OP
chmod +x "$tmp/op"

run() {
  env PATH="$tmp:$PATH" OP_LOG="$tmp/file" "$@" bash "$script" env
}

fail() {
  echo "FAIL $1" >&2
  exit 1
}

out=$(run APP_ENV=)
[ "$(cat "$tmp/file")" = app.prod.env ] || fail "no APP_ENV must read app.prod.env"
[ -e "$tmp/file.nomask" ] || fail "op run must not mask output, or the hidden LAB_LIVE value 1 blanks every 1 printed"
if grep -q '^DEV_DOMAIN_PASSWORD=' <<<"$out"; then fail "with no APP_ENV, which is prod, the dev password must be dropped"; fi

out=$(run APP_ENV=prod)
[ "$(cat "$tmp/file")" = app.prod.env ] || fail "APP_ENV=prod must read app.prod.env"
if grep -q '^DEV_DOMAIN_PASSWORD=' <<<"$out"; then fail "prod must never be handed the dev password"; fi

out=$(run APP_ENV=dev)
[ "$(cat "$tmp/file")" = app.dev.env ] || fail "APP_ENV=dev must read app.dev.env"
grep -qx 'NEXT_PUBLIC_SITE_URL=https://dev.example.com' <<<"$out" || fail "site URL must come from DOMAIN_NAME"
grep -qx 'NEXT_PUBLIC_GA_ID=G-TEST' <<<"$out" || fail "build settings must pass through"
grep -qx 'DEV_DOMAIN_PASSWORD=pw' <<<"$out" || fail "dev must be handed the dev password"
if grep -qE '^(AWS_ACCESS_KEY_ID|AWS_SECRET_ACCESS_KEY|TF_VAR_[A-Z_]+|WITH_ENV_UNDER_OP)=' <<<"$out"; then
  fail "AWS keys, TF_VAR_ settings and the re-entry flag must be stripped"
fi

args=$(env PATH="$tmp:$PATH" OP_LOG="$tmp/file" bash "$script" sh -c 'printf "%s\n" "$@"' x --port "a b")
[ "$args" = "--port
a b" ] || fail "every argument must reach the command unchanged"

if run APP_ENV=staging >/dev/null 2>&1; then fail "an unknown APP_ENV must be refused"; fi
if env PATH="$tmp:$PATH" OP_LOG="$tmp/file" bash "$script" >/dev/null 2>&1; then fail "no command must be refused"; fi
