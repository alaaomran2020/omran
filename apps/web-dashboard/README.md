# web-dashboard

**Role:** Merchant-facing dashboard — live post feed, AI extraction preview, **approval queue**, product library, page/policy/AI settings, analytics, and audit explorer.

**Stack:** Next.js 14 (App Router) · TypeScript · Tailwind CSS · TanStack Query · shadcn/ui · OIDC (Keycloak)

## Pages (planned)
| Route | Content |
|---|---|
| `/` | Live feed of ingested posts + pipeline status per post |
| `/approvals` | Approval queue (drafts, confidence, diffs, approve/reject/edit) |
| `/products` | Product library with store links & sync status |
| `/pages` | Connected FB pages, tokens, polling policy |
| `/settings/ai` | Models, thresholds, auto-approve policy, cost budget |
| `/analytics` | KPIs (funnel, cost, latency) from analytics-service |
| `/audit` | Immutable audit trail explorer |

## Dev
```bash
pnpm dev           # http://localhost:3000 (Next.js)
```
Authenticates via Keycloak (`http://localhost:8081`, realm `omran` — see `infra/keycloak/realm.json`).

## Build
```bash
pnpm build && pnpm start
```
