# DB migration runner — executes infra/db/migrations/*.sql in order.
# Simple shell-based runner (no framework dep); production can swap in
# flyway/golang-migrate/atlas without touching the Helm hook.
FROM postgres:16-alpine

COPY migrate.sh /usr/local/bin/migrate
RUN chmod +x /usr/local/bin/migrate

ENTRYPOINT ["migrate"]
