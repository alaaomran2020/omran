# ADR-006 — Outbox & idempotency (reliability contract)

**Status:** Accepted · **Date:** 2026-08-06

## Context
The publish/sync paths mutate a database *and* must emit events/perform store calls. A crash between the two loses events or creates duplicate store products. Kafka alone cannot give exactly-once here.

## Decision
- **Transactional outbox:** services that publish as a side effect of a DB write (catalog-publisher, sync-service, orchestrator) write to `outbox` in the **same transaction**; a background worker forwards to Kafka with `eventId`.
- **Idempotent consumers:** every consumer dedupes on `eventId` (unique index); poisoned events go to `.dead` topics (never crash the group).
- **Idempotent store writes:** `publish_jobs.idempotency_key` + adapter-side fetch-compare-update (ADR-004).
- Temporal activities are retried; DLQ replay tooling for manual recovery (`scripts/dlq-replay.sh`).

## Consequences
+ At-least-once + dedup ≈ effectively-once for business effects (no duplicate products, no lost events).
+ Consistent recovery story: replay events from DLQ/outbox.
− Extra table + worker per service — small, bounded complexity, shared helper in `packages/contracts`.

## Alternatives considered
- Kafka transactions (exactly-once) — rejected: requires specific broker config, high operational complexity, limited benefit for our outbound REST calls.
- Debezium CDC → Kafka — viable alternative; deferred (outbox worker simpler; CDC if we later need streaming analytics off Postgres).
