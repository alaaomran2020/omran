# ADR-002 — Event-driven architecture with Kafka

**Status:** Accepted · **Date:** 2026-08-06

## Context
The pipeline stages are independent (an extractor outage must not block ingestion; a store API outage must not block extraction). We need replay, consumer-group scaling, and decoupling between producers and consumers.

## Decision
- **Kafka (Redpanda-compatible in dev; MSK/Confluent in prod)** as the async backbone with **versioned topics** (`domain.event.v1`).
- **At-least-once delivery + idempotent consumers** (eventId unique index, dedup on consume).
- **Transactional outbox** for any event published as a side effect of a DB mutation (see ADR-006).
- Ordering: partition by natural key (`pageId`, `productId`) — per-entity ordering preserved; cross-entity ordering is not required.
- Synchronous HTTP only for user-facing reads/controls (BFF → services).

## Consequences
+ Stages decouple; consumers scale via partitions + KEDA.
+ Replay & audit (topics retained 7–14 days; compacted audit topic).
− Distributed-system complexity: poison messages, DLQs, schema evolution — all explicitly tooled (see §6).

## Alternatives considered
- REST choreography — rejected: no replay, N+1 failure modes, tight coupling.
- RabbitMQ — rejected: weaker replay/partitioning story for this volume.
- NATS JetStream — viable lighter option; rejected for ecosystem maturity and managed-offering availability in our target cloud.
