#!/usr/bin/env bash
set -euo pipefail

OS_NAME="$(uname -s)"
if [ "$OS_NAME" != "Linux" ]; then
  echo "[EROARE] Sistem nesuportat ($OS_NAME). Acest script rulează strict pe Linux."
  exit 1
fi

echo "[OK] Sistem Linux compatibil detectat ($(uname -m))."

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [ ! -d "desktop/node_modules" ]; then
  echo "Instalare runtime nativ Electron 22 pentru Linux..."
  (cd desktop && npm install --no-audit --no-fund)
fi

if [ ! -f "dist/index.html" ] || [ ! -f "dist-server/server.cjs" ]; then
  if [ ! -d "node_modules" ]; then
    echo "Instalare dependențe build..."
    npm install --no-audit --no-fund
  fi
  echo "Construire pachet aplicație..."
  npm run build
fi

echo "Pornire Y!Retro Messenger Nativ..."
cd desktop
npm start
