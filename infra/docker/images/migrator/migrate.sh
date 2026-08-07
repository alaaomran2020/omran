#!/bin/sh
# Applies infra/db/migrations/*.sql in lexicographic order via psql.
# Uses POSTGRES_URL (e.g. postgresql://user:pass@host:5432/db).
# Each migration runs in a single transaction; failures abort with non-zero.
set -eu

MIGRATIONS_DIR="/migrations"
if [ ! -d "$MIGRATIONS_DIR" ]; then
  echo "migrations dir not mounted at $MIGRATIONS_DIR — pass -v \$(pwd)/infra/db/migrations:$MIGRATIONS_DIR"
  exit 1
fi

echo "→ applying migrations from $MIGRATIONS_DIR"
for f in "$MIGRATIONS_DIR"/*.sql; do
  echo "  • $(basename "$f")"
  psql "$POSTGRES_URL" -v ON_ERROR_STOP=1 -1 -f "$f"
done
echo "✓ migrations complete"
