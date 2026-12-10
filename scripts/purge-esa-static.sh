#!/usr/bin/env bash
set -euo pipefail

RELEASE_ENV_FILE="${RELEASE_ENV_FILE:-/etc/star-share-release.env}"
if [[ -r "$RELEASE_ENV_FILE" ]]; then
  # shellcheck disable=SC1090
  source "$RELEASE_ENV_FILE"
fi

: "${ESA_SITE_ID:?Set ESA_SITE_ID in $RELEASE_ENV_FILE}"
ESA_STATIC_DOMAIN="${ESA_STATIC_DOMAIN:-starstaticfiles02.niceaigc.com}"

if (($# == 0)); then
  printf 'Usage: %s /starstatic/js/file.hash.js [...]\n' "$0" >&2
  printf 'Only use this for a proven bad cached object; normal releases need no purge.\n' >&2
  exit 2
fi
if (($# > 1000)); then
  printf 'Refusing more than 1000 URLs; PurgeCaches accepts at most 1000 per request.\n' >&2
  exit 2
fi

command -v aliyun >/dev/null 2>&1 || { echo 'aliyun CLI is not installed' >&2; exit 1; }
command -v python3 >/dev/null 2>&1 || { echo 'python3 is not installed' >&2; exit 1; }

targets=()
for path in "$@"; do
  [[ "$path" == /starstatic/* ]] || { printf 'Refusing non-static target: %s\n' "$path" >&2; exit 2; }
  targets+=("https://${ESA_STATIC_DOMAIN}${path}")
done
# Aliyun credentials come from ~/.aliyun/config.json (`aliyun configure`).
content="$(printf '%s\n' "${targets[@]}" | python3 -c 'import json,sys; print(json.dumps({"Files":[line.strip() for line in sys.stdin if line.strip()]}))')"
aliyun esa PurgeCaches --SiteId "$ESA_SITE_ID" --Type file --Content "$content"
