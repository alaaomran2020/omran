# ADR-001 — Monorepo & service boundaries

**Status:** Accepted · **Date:** 2026-08-06

## Context
The platform is one product with a tightly-coupled pipeline (ingest → extract → enrich → approve → publish → sync). We needed a repo strategy that keeps the pipeline coherent while allowing services to scale and deploy independently.

## Decision
- **Monorepo** with pnpm workspaces (`apps/`, `services/`, `packages/`), one CI, shared contracts in `packages/contracts`.
- **Nine services + one app**, each owning its database tables and its Kafka topics (see architecture §5).
- Service boundary rule: *a service may only touch its own tables; cross-service reads go through events or the BFF.* The one exception is read-only projections (approval queue reads `approval_tasks`, which the orchestrator owns).

## Consequences
+ Atomic cross-service changes (contract + producer + consumer in one PR).
+ Shared tooling/CI; no dependency drift.
− Repo becomes large; mitigated by pnpm workspaces, per-service CI targets, and CODEOWNERS.

## Alternatives considered
- Polyrepo — rejected: contract changes would require multi-repo coordination for every event version bump.
- Modular monolith — rejected: ingestion/AI/publish have very different scaling and failure profiles.
