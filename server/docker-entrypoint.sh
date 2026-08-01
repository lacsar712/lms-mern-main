#!/bin/sh
set -e

echo "[entrypoint] Waiting for MongoDB..."
i=0
until node --input-type=module -e "
import mongoose from 'mongoose';
await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 3000 });
await mongoose.disconnect();
" >/dev/null 2>&1; do
  i=$((i + 1))
  if [ "$i" -gt 30 ]; then
    echo "[entrypoint] MongoDB not ready after ~60s — aborting."
    exit 1
  fi
  sleep 2
done
echo "[entrypoint] MongoDB is ready."

if [ "${SEED_ON_START:-true}" = "true" ]; then
  echo "[entrypoint] Seeding admin + demo data (idempotent)..."
  node seeders/seedAdmin.js --demo
fi

echo "[entrypoint] Starting LMS API on port ${PORT:-5000}..."
exec node index.js
