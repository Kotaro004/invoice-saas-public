#!/usr/bin/env bash
set -euo pipefail

# Railway's startCommand overrides Docker CMD. Keep it absent so Railway
# executes the exact command baked into Dockerfile.worker.
if grep -Eq '^[[:space:]]*startCommand[[:space:]]*=' railway.worker.toml; then
  echo "railway.worker.toml must not override Dockerfile.worker CMD" >&2
  exit 1
fi

grep -Fq 'CMD ["./node_modules/.bin/tsx", "src/workers/email-worker.ts"]' Dockerfile.worker || {
  echo "Dockerfile.worker CMD differs from the verified tsx CLI command" >&2
  exit 1
}
echo "Worker Railway command matches Dockerfile CMD (no startCommand override)."
