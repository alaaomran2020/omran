#!/usr/bin/env bash
# One-command local bootstrap for the Omran AI Agent.
#   ./scripts/bootstrap-dev.sh
set -euo pipefail

cd "$(dirname "$0")/.."

echo "▸ checking prerequisites"
command -v docker >/dev/null || { echo "docker required"; exit 1; }
docker compose version >/dev/null || { echo "docker compose v2 required"; exit 1; }

echo "▸ preparing .env"
if [ ! -f .env ]; then cp .env.example .env; echo "  created .env from .env.example"; fi

echo "▸ starting infrastructure"
make infra

echo "▸ waiting for infra health (postgres, redpanda, temporal, minio)"
for i in $(seq 1 60); do
  if docker compose -f infra/docker/compose/docker-compose.yml exec -T postgres pg_isready -U omran -d omran >/dev/null 2>&1; then
    echo "  postgres ready"; break
  fi
  [ "$i" = "60" ] && { echo "postgres not ready in time"; exit 1; }
  sleep 2
done

echo "▸ starting application services"
make dev

echo
echo "✓ Done — services:"
echo "  Dashboard   http://localhost:3000"
echo "  API BFF     http://localhost:8080/api/health"
echo "  Kafka UI    http://localhost:8082"
echo "  Temporal UI http://localhost:8088"
echo "  Keycloak    http://localhost:8081  (admin/admin, realm omran)"
echo "  Grafana     http://localhost:3001  (admin/admin)"
echo "  MailHog     http://localhost:8025"
echo
echo "  Seed demo FB posts: make seed"
