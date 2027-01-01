#!/bin/sh
# Установка рабочей платформы. Повторный запуск сохраняет пароли и обновляет приложение.
set -eu
cd "$(dirname "$0")/.."
command -v docker >/dev/null && docker compose version >/dev/null 2>&1 || { echo "Сначала установите Docker: https://docs.docker.com/engine/install/ubuntu/"; exit 1; }
umask 077
if [ ! -f .env ]; then
  printf 'Адрес платформы без https:// (например, jol.example.kz): '; read -r DOMAIN
  case "$DOMAIN" in ''|*/*|*:*|*' '*) echo "Нужен только домен, без https:// и косой черты"; exit 1;; esac
  rnd() { od -An -tx1 -N32 /dev/urandom | tr -d ' \n'; }
  { echo "DOMAIN=$DOMAIN"; echo "DB_PASSWORD=$(rnd)"; echo "SESSION_SECRET=$(rnd)"; echo "ANTHROPIC_API_KEY="; echo "AI_MODEL="; } > .env
  FIRST=1
fi
mkdir -p backups
docker compose build
docker compose up -d --wait
echo "Приложение запущено: https://$(sed -n 's/^DOMAIN=//p' .env)"
if [ "${FIRST:-}" ]; then sh deploy/admin.sh; fi
