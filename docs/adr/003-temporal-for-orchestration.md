# ADR-003 — Temporal for workflow orchestration

**Status:** Accepted · **Date:** 2026-08-06

## Context
The ingest→publish flow is long-running (human approval can take hours), spans multiple services, must survive pod restarts, retry store calls with backoff, and produce a complete audit history. Building this with a plain consumer + state machine is error-prone.

## Decision
- **Temporal** owns the pipeline workflow (`ingest_post`) with:
  - durable execution (workflow state survives worker restarts),
  - per-activity retries with exponential backoff + jitter,
  - **human-task pattern**: workflow waits on `approval-decision` signal with timeout (approve/reject/edit),
  - built-in visibility (history = audit trail),
  - Temporal Cloud in prod (managed, multi-AZ), dev server in compose.

## Consequences
+ Human-in-the-loop becomes a first-class primitive; no bespoke task DB/state machine.
+ Free audit trail; deterministic replay; easy to add new stages (activities).
− New operational dependency (Temporal infra) — Cloud in prod, self-hosted in dev.
− Workflow code must be deterministic (no side effects outside activities) — enforced by code review + tests.

## Alternatives considered
- AWS Step Functions — viable managed option; rejected: vendor lock-in, weaker per-activity retry primitives for long human-timeouts.
- Zeebe/Camunda — rejected: heavier, more complex for our pipeline.
- Hand-rolled (Kafka + state tables) — rejected: high complexity, no retries/history for free.
