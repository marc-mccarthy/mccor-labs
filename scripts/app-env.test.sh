#!/usr/bin/env bash
set -euo pipefail
root="$(dirname "$0")/.."
prod="$root/app.env"
dev="$root/app.dev.env"

fail() {
  echo "FAIL $1" >&2
  exit 1
}

[ "$(cut -d= -f1 "$prod")" = "$(cut -d= -f1 "$dev")" ] || fail "app.env and app.dev.env must list the same keys in the same order"
[ "$(sed 's#op://McCor Labs/McCor Labs/#op://McCor Labs/McCor Labs Dev/#' "$prod")" = "$(cat "$dev")" ] ||
  fail "app.dev.env must match app.env except that it points at the McCor Labs Dev item"
if grep -q 'McCor Labs Dev' "$prod"; then fail "app.env must not point at the dev item"; fi

for file in "$prod" "$dev"; do
  bad=$(grep -vE '^[A-Z][A-Z0-9_]*="op://[^"]+"$' "$file" | grep -vxF 'NEXT_PUBLIC_LAB_LIVE=1' || true)
  [ -z "$bad" ] || fail "$(basename "$file") may hold only op:// references, found: $bad"
done
