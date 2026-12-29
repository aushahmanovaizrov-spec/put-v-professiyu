#!/bin/sh
# Код приглашения администратора: sh deploy/admin.sh адрес@gmail.com
set -eu
cd "$(dirname "$0")/.."
docker compose exec -T app node_modules/.bin/tsx scripts/create-admin.ts --email "${1:?Укажите адрес Google}"
