#!/bin/sh
set -eu
umask 077
cd "$(dirname "$0")/.."
mkdir -p backups
file="lean-$(date -u +%Y%m%dT%H%M%SZ).lean"
docker compose run --rm --no-deps --user "$(id -u):$(id -g)" maintenance backup "/backup/$file"
echo "backups/$file"
