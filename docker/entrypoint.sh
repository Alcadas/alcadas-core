#!/bin/sh
set -e

LOCK_HASH_FILE="/app/node_modules/.package-lock.sha256"
CURRENT_HASH=""
if [ -f "/app/package-lock.json" ]; then
  CURRENT_HASH=$(sha256sum /app/package-lock.json | awk '{print $1}')
fi

SAVED_HASH=""
if [ -f "$LOCK_HASH_FILE" ]; then
  SAVED_HASH=$(cat "$LOCK_HASH_FILE")
fi

# Garante que as dependencias do Nx estejam presentes e sincronizadas com o package-lock.json
if [ ! -d "/app/node_modules/@nx" ] || [ "$CURRENT_HASH" != "$SAVED_HASH" ]; then
  echo "📦 Sincronizando node_modules na inicialização..."
  npm ci --prefer-offline --no-audit
  if [ -n "$CURRENT_HASH" ]; then
    echo "$CURRENT_HASH" > "$LOCK_HASH_FILE"
  fi
fi

exec "$@"
