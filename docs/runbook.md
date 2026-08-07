# Operational Runbook

On-call procedures for the Omran AI Agent platform. Every alert should link to the relevant section.

## R1 — Publish failures spike (`product.publish_failed` > 5% of approved)

1. Grafana → Pipeline Health → "publish failures by error class" — classify:
   - **Store 4xx** (validation): inspect `publish_jobs.request`; likely taxonomy/mapping change → fix mapping config, replay via dashboard "Retry".
   - **Store 5xx/timeouts**: store outage → wait for adapter backoff; nothing to do.
   - **Auth errors**: check `STORE_API_*` secret rotation; rotate in Secrets Manager (ESO syncs within 1 h).
2. Replay DLQ: `./scripts/dlq-replay.sh --topic omran.product.publish_failed.v1 --limit 100`.

## R2 — Consumer lag grows (KEDA at max, lag > 10k)

1. Check Kafka lag panel: which group? `ai-extractor`/`enricher` → LLM provider rate limits → check provider dashboard; open circuit breaker should fail over to fallback provider.
2. If provider fine → check for **poisoned messages** (schema errors): inspect `.dead` topic count; fix producer bug, replay `.dead`.
3. If burst is genuine (flash sale on FB) → KEDA will scale; verify node capacity (Karpenter).

## R3 — Stuck workflow (`approval_tasks.state` = awaiting > 72 h, or workflow no progress)

1. Temporal UI → workflow history → find the stalled activity.
2. Common causes: activity heartbeat timeout, store API hang, missing signal (dashboard bug).
3. Cancel + re-run from stage: `temporal workflow cancel` then dashboard "Reprocess".
4. Timeout is intentional (72 h) — approvals expire and emit `rejected`.

## R4 — LLM provider degradation / outage

1. Router fallback chain handles it automatically; verify via `ai.usage`/provider metrics.
2. If all external providers down → `vllm` local tier serves (lower quality); alert threshold: extraction success < 99%.
3. Post-incident: replay affected `post.ingested` events with `--from <ts>` (`scripts/dlq-replay.sh`-style replay utility).

## R5 — Facebook webhooks stop arriving

1. Verify `facebook_posts` ingestion rate (dashboard feed).
2. Check Facebook app dashboard → webhooks → "Last delivery"; re-verify token:
   ```bash
   curl -G https://graph.facebook.com/v20.0/me/subscribed_apps -H "Authorization: Bearer $FB_PAGE_ACCESS_TOKEN"
   ```
3. If token expired → rotate in Secrets Manager; poller fallback continues ingestion (only loses real-time).

## R6 — Store webhook outage / sync drift

1. Reconciliation CronJob (2 h in prod) detects drift → `sync.report` + Slack alert.
2. Run manual reconcile: `kubectl create job --from=cronjob/omran-reconciliation manual-reconcile`.
3. Review `sync_jobs` diff; decide apply vs ignore (drift report in dashboard).

## R7 — DB issues (RDS)

1. Connection storms: check pool sizes; scale readers via `POSTGRES_URL` reader endpoint for analytics.
2. Storage > 80%: RDS autoscaling should handle; else extend `max_allocated_storage`.
3. PITR restore drill: restore snapshot to temp instance, verify, promote on disaster.

## R8 — Secrets rotation

1. Update value in Secrets Manager (`omran/{env}/app`).
2. ESO refreshes within `refreshInterval` (1 h); pods pick up on restart — or `kubectl rollout restart deployment -n omran-<env>`.
3. Rotate store/FB tokens **before** expiry; calendar reminders in #ops.

## R9 — Full DR (region loss)

1. **RPO ≤ 15 min / RTO ≤ 4 h** target.
2. Restore RDS from cross-region snapshot → point `POSTGRES_URL` (Helm value).
3. S3 `raw/` + `media/` from cross-region replica → repoint bucket.
4. Replay Kafka events from backup (S3 mirror) for last-15-min gap.
5. Argo CD re-sync cluster; smoke test publish flow with a fixture post.

## Definitions

| Term | Meaning |
|---|---|
| `.dead` topic | poison events (schema/processing errors) — never auto-replayed |
| `.dlq` topic | retried-out events — replayable |
| `needs_manual` | publish job requiring human fix (dashboard ops view) |
