#!/bin/sh
# Runs as the forced command of the GitHub Actions deploy key (see docs/deployment.md),
# so the key can only deploy a tag, restart or show status, never open a shell.
set -euf
cd "$(dirname "$0")"

set -- ${SSH_ORIGINAL_COMMAND:-"$@"}

case "${1:-}" in
  deploy)
    tag="${2:-}"
    case "$tag" in
      '' | *[!A-Za-z0-9._-]*) echo "usage: deploy <image tag>" >&2; exit 2 ;;
    esac
    IMAGE_TAG="$tag" docker compose pull app
    { grep -v '^IMAGE_TAG=' .env 2>/dev/null || true; printf 'IMAGE_TAG=%s\n' "$tag"; } > .env.next
    mv .env.next .env
    docker compose up -d --wait --wait-timeout 120 app || { docker compose logs --tail 100 app; exit 1; }
    echo "deployed $tag"
    ;;
  restart)
    docker compose restart app
    docker compose up -d --wait --wait-timeout 120 app || { docker compose logs --tail 100 app; exit 1; }
    echo "restarted"
    ;;
  status)
    docker compose ps app
    ;;
  *)
    echo "usage: deploy <tag> | restart | status" >&2
    exit 2
    ;;
esac
