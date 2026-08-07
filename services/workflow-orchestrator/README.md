# workflow-orchestrator

**Role:** Defines and executes the durable **`ingest_post` workflow** on Temporal — the pipeline's state machine. Coordinates activities across services (extract, enrich, publish), implements the **human-in-the-loop approval** (waiting on signals with timeout), records every run, and exposes the control API the dashboard calls.

**Language/stack:** TypeScript · Node 22 · Temporal TS SDK · Express (control API) · kafkajs

## The workflow (see docs/architecture.md §4.3)

```
ingest_post(postId, pageId)
  ├─ activity: extract_product       (ai-extractor via event or direct call)
  ├─ activity: enrich_product        (enricher)
  ├─ create approval task + emit product.enriched
  ├─ wait for signal: approve | reject | edit        (timeout: APPROVAL_TIMEOUT_HOURS)
  │    └─ auto-approve shortcut when confidence ≥ AUTO_APPROVE_CONFIDENCE_THRESHOLD
  ├─ activity: publish_to_store      (catalog-publisher, idempotent, retried)
  ├─ emit product.approved / product.published
  └─ optional: comment on FB post with store link
```

**Why Temporal:** durable execution (survives pod restarts), built-in retries with backoff, human-task signals, full history/visibility, and deterministic replay — the audit trail of every product run is free.

## Control API (called by api-gateway BFF)
| Route | Purpose |
|---|---|
| `GET /approvals?status=&page=` | approval queue (projection) |
| `POST /approvals/:id/approve` | `signal: approve` |
| `POST /approvals/:id/reject` | `signal: reject {reason}` |
| `POST /approvals/:id/edit` | `signal: edit {patch}` (new product version → re-publish) |
| `GET /workflows/:workflowId` | run timeline (Temporal history summary) |

## Local
```bash
pnpm dev          # runs worker + control API
pnpm test         # workflow unit tests (Temporal test env)
```
Temporal server + UI run in docker compose (UI at http://localhost:8088).
