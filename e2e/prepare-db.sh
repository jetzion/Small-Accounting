#!/bin/sh
# Recreate the throwaway E2E database (DATABASE_URL comes from playwright.config.ts).
set -e
docker compose exec -T db psql -U postgres -qc "DROP DATABASE IF EXISTS small_accounting_e2e WITH (FORCE)"
docker compose exec -T db psql -U postgres -qc "CREATE DATABASE small_accounting_e2e"
pnpm exec prisma migrate deploy
pnpm exec prisma db seed
