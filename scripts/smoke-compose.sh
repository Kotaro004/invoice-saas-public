#!/usr/bin/env sh
set -eu
COMPOSE="docker compose -f docker-compose.smoke.yml"
cleanup() { docker rm -f invoice-saas-keep-web invoice-saas-keep-worker invoice-saas-keep-migrate >/dev/null 2>&1 || true; $COMPOSE down --volumes --remove-orphans; }
trap cleanup EXIT

# Build the exact production images once; the web image must also prove that
# its bundled Prisma CLI and migration files work independently of Dockerfile.migrate.
$COMPOSE build web worker migrate

# Preserve the three production images in stopped containers, then discard the
# large BuildKit cache and unrelated images before pulling the S3 smoke services.
# GitHub-hosted runners have a finite disk budget; MinIO refuses writes when
# available disk falls below its safety threshold, even for a tiny test object.
docker create --name invoice-saas-keep-web invoice-saas-web-smoke >/dev/null
docker create --name invoice-saas-keep-worker invoice-saas-worker >/dev/null
docker create --name invoice-saas-keep-migrate invoice-saas-migrate >/dev/null
docker buildx prune --all --force
docker image prune --all --force
docker system df

$COMPOSE up -d postgres
postgres=""
for attempt in $(seq 1 30); do
  postgres_id="$($COMPOSE ps -q postgres)"
  postgres="$(docker inspect --format='{{.State.Health.Status}}' "$postgres_id" 2>/dev/null || true)"
  [ "$postgres" = healthy ] && break
  sleep 2
done
if [ "$postgres" != healthy ]; then
  $COMPOSE ps
  $COMPOSE logs --no-color postgres
  echo "Compose smoke failed: PostgreSQL did not become healthy." >&2
  exit 1
fi

# This command runs inside the final Dockerfile.web runtime image, not the
# standalone migration image. It verifies the Prisma CLI, engine and prisma/
# migration directory that Railway's web pre-deploy command will use.
$COMPOSE run --rm --no-deps web node node_modules/prisma/build/index.js migrate deploy

# Also verify the dedicated one-off migration image used by Compose.
$COMPOSE run --rm migrate
$COMPOSE run --rm s3-smoke
$COMPOSE up -d web worker

for attempt in $(seq 1 36); do
  web_id="$($COMPOSE ps -q web)"
  worker_id="$($COMPOSE ps -q worker)"
  web="$(docker inspect --format='{{.State.Health.Status}}' "$web_id" 2>/dev/null || true)"
  worker="$(docker inspect --format='{{.State.Health.Status}}' "$worker_id" 2>/dev/null || true)"
  if [ "$web" = healthy ] && [ "$worker" = healthy ]; then
    dashboard_headers="$(curl --silent --show-error --max-redirs 0 --dump-header - --output /dev/null http://127.0.0.1:3000/dashboard)"
    dashboard_status="$(printf '%s\n' "$dashboard_headers" | awk 'NR == 1 { print $2 }')"
    dashboard_location="$(printf '%s\n' "$dashboard_headers" | awk 'tolower($1) == "location:" { $1 = ""; sub(/^ /, ""); sub(/\r$/, ""); print; exit }')"
    if [ "$dashboard_status" != "307" ] || [ -z "$dashboard_location" ]; then
      echo "Compose smoke failed: unauthenticated /dashboard must return HTTP 307 with a Location header." >&2
      printf '%s\n' "$dashboard_headers" >&2
      exit 1
    fi
    node -e 'const target = new URL(process.argv[1], "http://localhost"); process.exit(target.pathname === "/" ? 0 : 1)' "$dashboard_location" || {
      echo "Compose smoke failed: /dashboard redirected somewhere other than /." >&2
      printf 'Location: %s\n' "$dashboard_location" >&2
      exit 1
    }
    echo "Compose smoke passed: unauthenticated /dashboard returns HTTP 307 to /."
    echo "Compose smoke passed: final web image migrations, dedicated migration image, S3 adapter, web and worker healthy."
    exit 0
  fi
  sleep 5
done

$COMPOSE ps
$COMPOSE logs --no-color web worker migrate minio s3-smoke
echo "Compose smoke failed: healthchecks did not become healthy." >&2
exit 1
