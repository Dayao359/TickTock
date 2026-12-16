#!/bin/sh
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
PROJECT_ROOT=$(CDPATH= cd -- "$SCRIPT_DIR/../.." && pwd)
COMPOSE_FILE="$PROJECT_ROOT/deployment/docker/docker-compose.yml"
ENV_FILE="$PROJECT_ROOT/deployment/env/.env.backend"

if [ ! -f "$ENV_FILE" ]; then
  echo "Missing deployment environment file: $ENV_FILE" >&2
  echo "Copy deployment/env/backend.env.example to deployment/env/.env.backend and configure it first." >&2
  exit 1
fi

docker compose -f "$COMPOSE_FILE" up -d --build
