#!/usr/bin/env bash
set -euo pipefail
root="$(dirname "$0")/.."

case "${APP_ENV:-prod}" in
  prod) settings="$root/app.prod.env" ;;
  dev) settings="$root/app.dev.env" ;;
  *)
    echo "APP_ENV must be prod or dev, not $APP_ENV" >&2
    exit 1
    ;;
esac

if [ "$#" -eq 0 ]; then
  echo "usage: with-env.sh <command> [args...]" >&2
  exit 1
fi

if [ -z "${WITH_ENV_UNDER_OP:-}" ]; then
  exec op run --no-masking --env-file="$settings" -- env WITH_ENV_UNDER_OP=1 bash "$0" "$@"
fi

unset WITH_ENV_UNDER_OP AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY
if [ "${APP_ENV:-prod}" != dev ]; then unset DEV_DOMAIN_PASSWORD; fi
while IFS= read -r name; do
  unset "$name"
done < <(compgen -e | grep '^TF_VAR_' || true)
export NEXT_PUBLIC_SITE_URL="https://$DOMAIN_NAME"
exec "$@"
