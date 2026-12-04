#!/usr/bin/env bash
set -euo pipefail

grep -Fq 'CMD ["./node_modules/.bin/tsx", "src/workers/email-worker.ts"]' Dockerfile.worker || {
  echo "Dockerfile.worker must define the worker entrypoint." >&2
  exit 1
}
echo "Worker Dockerfile entrypoint is present."
