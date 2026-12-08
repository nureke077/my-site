#!/bin/bash
# Запуск мобильного приложения на Mac: двойной щелчок по этому файлу.
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js не установлен. Скачайте с https://nodejs.org (кнопка LTS), установите и запустите этот файл снова."
  read -r -p "Нажмите Enter, чтобы закрыть окно…"
  exit 1
fi
echo "Запускаю приложение… Не закрывайте это окно, пока пользуетесь приложением."
(sleep 3; open "http://127.0.0.1:${PORT:-8000}/app") &
node src/server.js
echo
read -r -p "Приложение остановлено. Нажмите Enter, чтобы закрыть окно…"
