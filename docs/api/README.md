# API specifications

Per-service OpenAPI specs live next to each service (`services/<name>/openapi.yaml`).
The BFF's spec (`services/api-gateway/openapi.yaml`) is the authoritative external contract.

| Spec | Scope |
|---|---|
| `services/api-gateway/openapi.yaml` | External: dashboard API (auth, approvals, analytics, config) |
| `services/workflow-orchestrator/` | Internal control API (approve/reject/edit signals) |
| `services/analytics-service/` | Internal reporting API |
| `packages/contracts/events/*.schema.json` | Event schemas (not REST) |

Conventions:
- Version the API via `info.version`; breaking changes require a client-coordinated release.
- All errors: `{ "error": { "code", "message", "traceId" } }`.
- Rate limit responses: `429` + `Retry-After`.
