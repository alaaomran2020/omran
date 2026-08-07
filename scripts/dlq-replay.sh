#!/usr/bin/env bash
# Replay events from a dead-letter / DLQ topic back into the main topic.
# Usage:
#   ./scripts/dlq-replay.sh --topic omran.product.publish_failed.v1 [--limit 100] [--dry-run]
set -euo pipefail

BROKERS="${KAFKA_BROKERS:-redpanda:9092}"
TOPIC=""
LIMIT=0
DRY_RUN=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --topic) TOPIC="$2"; shift 2 ;;
    --limit) LIMIT="$2"; shift 2 ;;
    --dry-run) DRY_RUN=1; shift ;;
    *) echo "unknown arg: $1"; exit 1 ;;
  esac
done

[ -n "$TOPIC" ] || { echo "--topic is required"; exit 1; }

# Uses the Redpanda rpk CLI (dev container). In prod use kafka-console-consumer
# via a kubectl exec on the broker side or the Confluent CLI.
docker compose -f infra/docker/compose/docker-compose.yml exec -T redpanda \
  rpk topic consume "$TOPIC" --offset newest --group dlq-replay \
  --num "$LIMIT" 2>/dev/null | while read -r line; do
    if [ "$DRY_RUN" = "1" ]; then
      echo "[dry-run] would replay: ${line:0:120}"
    else
      echo "$line" | docker compose -f infra/docker/compose/docker-compose.yml exec -T redpanda \
        rpk topic produce "${TOPIC%.dlq}" >/dev/null 2>&1 || true
    fi
  done

echo "replay complete ($([ "$DRY_RUN" = 1 ] && echo dry-run) topic=$TOPIC)"
