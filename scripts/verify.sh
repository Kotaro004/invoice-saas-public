#!/usr/bin/env bash
# Runs the same checks as the CI "quality" job and prints a summary.
# Usage: npm run verify   (needs PostgreSQL and Redis; the .devcontainer provides both)
set -u
cd "$(dirname "$0")/.."

: "${DATABASE_URL:?DATABASE_URL is not set. Open the project in the Codespace/devcontainer or export the CI variables.}"
: "${REDIS_URL:?REDIS_URL is not set.}"

results=()
failed=0

run_step() {
  local name="$1"; shift
  echo ""
  echo "=== ${name} ==="
  if "$@"; then
    results+=("OK      ${name}")
  else
    results+=("FALLO   ${name}")
    failed=1
  fi
}

run_step "Worker usa el CMD del Dockerfile" bash scripts/check-worker-command.sh
run_step "Auditoría de dependencias (high)" npm audit --audit-level=high
run_step "Prisma generate" npx prisma generate
run_step "Migraciones" npx prisma migrate deploy
run_step "Tests (Vitest)" npm test
run_step "Cierre SIGTERM del worker" npm run smoke:worker-sigterm
run_step "Typecheck" npm run typecheck
run_step "ESLint" npm run lint
run_step "Build de producción" npm run build

echo ""
echo "================ RESUMEN ================"
printf '%s\n' "${results[@]}"
echo "========================================="
if [ "$failed" -ne 0 ]; then
  echo "Hay pasos con fallo. Copia el resumen y el primer error de cada paso."
  exit 1
fi
echo "Todo en verde."
