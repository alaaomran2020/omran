# api-gateway (BFF)

**Role:** The single entry point for the dashboard. Authenticates users (OIDC/JWT via Keycloak), enforces RBAC, rate-limits, fans out to service APIs (workflow-orchestrator control API, analytics-service, config), composes dashboard views, and audits every user action.

**Language/stack:** TypeScript · Node 22 · NestJS-style modular Express app · jose (JWT/JWKS) · Redis (rate limit)

## Routes
| Route | Backend | Note |
|---|---|---|
| `GET /api/health` | — | liveness |
| `GET/POST /api/pages`, `/api/policies`, `/api/ai/settings` | config store (DB) | tenant config |
| `GET /api/approvals?status=` | workflow-orchestrator | approval queue |
| `POST /api/approvals/:id/{approve,reject,edit}` | workflow-orchestrator (Temporal signal) | human decisions |
| `GET /api/pipeline/runs/:workflowId` | workflow-orchestrator | step timeline |
| `GET /api/analytics/*` | analytics-service | KPIs |
| `POST /api/products/:id/republish` · `retry-dlq` | orchestrator/publisher | manual ops |

## Auth & RBAC
- Validate JWT against Keycloak JWKS (`KEYCLOAK_JWKS_URL`), cache keys in Redis.
- Roles: `admin` (everything), `approver` (queue + edits), `viewer` (read-only), `developer` (ops: DLQ replay, republish).
- Every mutating request writes an `audit.event.v1` (outbox).
