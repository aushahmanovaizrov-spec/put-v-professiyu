#!/bin/sh
# Восстановление: sh deploy/restore.sh backups/pvp-ДАТА.dump
set -eu
cd "$(dirname "$0")/.."
f="${1:?Укажите файл копии}"; [ -s "$f" ] || { echo "Файл не найден: $f"; exit 1; }
printf 'Все текущие данные будут заменены копией %s. Введите ДА: ' "$f"; read -r a; [ "$a" = "ДА" ] || { echo "Отменено"; exit 1; }
docker compose exec -T backup sh /backup.sh
docker compose stop app
docker compose exec -T db psql -q -U pvp -d postgres -c 'drop database pvp with (force)' -c 'create database pvp'
docker compose exec -T db pg_restore -U pvp -d pvp --no-owner --exit-on-error < "$f"
docker compose start app
echo "Готово. Прежние данные сохранены последней копией в папке backups."
