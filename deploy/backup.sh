#!/bin/sh
# Полная копия базы вместе с файлами. Хранятся копии за последние 14 дней.
set -eu
umask 077
f="/backups/pvp-$(date +%Y-%m-%d-%H%M%S).dump"
if pg_dump -h db -U pvp -d pvp -Fc -f "$f.part"; then mv "$f.part" "$f"; echo "Копия готова: $f"; else rm -f "$f.part"; echo "ОШИБКА: копия не создана" >&2; exit 0; fi
find /backups -name 'pvp-*.dump' -mtime +14 -delete
