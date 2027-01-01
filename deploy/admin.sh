#!/bin/sh
# Новый администратор: sh deploy/admin.sh. Логин и временный пароль показываются один раз.
set -eu
cd "$(dirname "$0")/.."
docker compose exec -T app node_modules/.bin/tsx scripts/create-admin.ts
