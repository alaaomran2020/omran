# Omran AI Agent — System Architecture

> **AI-powered automation platform** that watches Facebook pages/groups and automatically turns their posts into products inside **OmranToys.store** — with AI extraction, enrichment, human approval, and continuous sync.

| | |
|---|---|
| **Document owner** | Platform Architecture |
| **Status** | v1.0 — Approved for implementation |
| **Reference diagrams** | `docs/architecture-diagrams.html` (interactive) · `docs/diagrams/*.png` |
| **Repository layout** | `services/` · `packages/` · `infra/` · `docs/` (see [Folder Structure](#folder-structure)) |

---

## Table of contents

1. [Executive summary](#1-executive-summary)
2. [Business context & requirements](#2-business-context--requirements)
3. [Architecture principles](#3-architecture-principles)
4. [Architecture overview — diagrams](#4-architecture-overview--diagrams)
5. [Service catalog](#5-service-catalog)
6. [Communication design](#6-communication-design)
7. [Data model & storage](#7-data-model--storage)
8. [AI / LLM subsystem](#8-ai--llm-subsystem)
9. [Security & compliance](#9-security--compliance)
10. [Observability & reliability](#10-observability--reliability)
11. [Folder structure](#11-folder-structure)
12. [Technology stack](#12-technology-stack)
13. [Environment configuration](#13-environment-configuration)
14. [Docker architecture](#14-docker-architecture)
15. [Production deployment plan](#15-production-deployment-plan)
16. [Phased delivery roadmap](#16-phased-delivery-roadmap)
17. [ADRs & related documents](#17-adrs--related-documents)

---

## 1. Executive summary

Omran AI Agent is an **event-driven, human-in-the-loop microservices platform** that closes the loop between social media and e-commerce:

1. **Ingest** — Facebook Page/Group posts arrive via Graph API webhooks or scheduled polling.
2. **Extract** — an LLM pipeline (text + vision) turns each post into a *structured product draft* with per-field confidence scores.
3. **Enrich** — normalization, price parsing (AR/EN), category classification against the store taxonomy, image processing, and **semantic deduplication** (pgvector).
4. **Approve** — a durable Temporal workflow waits on a human (or auto-publishes when confidence ≥ policy threshold).
5. **Publish** — an idempotent commerce adapter creates/updates the product on **OmranToys.store** (WooCommerce REST, with Shopify/Magento adapters pluggable).
6. **Sync** — bidirectional reconciliation keeps the store product and the Facebook post in lockstep (edits → price/image updates; deletions → disable).

**Key architectural choices** (rationale in [§3](#3-architecture-principles) and ADRs):

| Decision | Choice | Why |
|---|---|---|
| Workflow engine | **Temporal** | Durable execution, automatic retries, built-in human-task (signal) pattern, audit of every run |
| Event backbone | **Kafka / Redpanda** | Async decoupling, replay, consumer-group scaling, at-least-once + dedup |
| System of record | **PostgreSQL 16 + pgvector** | Relational integrity for products/orders of record + semantic dedup in one engine |
| AI layer | **Provider-agnostic LLM gateway** | OpenAI / Anthropic / Gemini / local vLLM with fallback & cost routing |
| Human review | **Dashboard + Temporal signals** | Confidence-gated auto-publish; humans always in the loop for low-confidence items |
| Store integration | **Commerce adapter pattern** | WooCommerce first, Shopify/Magento by configuration, zero pipeline changes |
| Delivery | **Monorepo + Docker + Kubernetes (EKS) + GitOps (Argo CD)** | One source of truth, reproducible dev→prod promotion |

> **Target scale:** 10–50 connected Facebook pages → up to **~5,000 products/month** (≈ 10 posts/min peak), with horizontal scaling to 500+ pages.

---

## 2. Business context & requirements

### 2.1 Functional requirements

| # | Requirement |
|---|---|
| F1 | Continuously capture posts (text + photos + albums) from configured Facebook Pages/Groups |
| F2 | Auto-extract: product name, description, price, currency, condition, stock, variations, tags, category |
| F3 | Handle Arabic + English content and mixed AR/EN price formats (e.g., `سعر 250 ج.م`, `$25`) |
| F4 | De-duplicate against existing store products; optionally update price/stock of the matched product |
| F5 | Human review queue in the dashboard; approve / reject / edit drafts |
| F6 | Auto-publish when AI confidence exceeds a configurable threshold and page policy allows |
| F7 | Publish to OmranToys.store: product, media, category mapping, stock, price |
| F8 | Sync: FB post edit → update store product; FB post delete → disable product; store-side changes → notify |
| F9 | Analytics: volume, conversion of posts→products, AI cost per product, approval latency, failure rates |
| F10 | Audit trail for every decision (AI + human), including prompt/model versions used |

### 2.2 Non-functional requirements

| Category | Requirement |
|---|---|
| **Availability** | 99.9% for control plane; ingestion/publish paths degrade gracefully (queue-backed) |
| **Latency** | Post → draft ≤ 90 s p95; approve → live product ≤ 15 s; dashboard queries ≤ 300 ms p95 |
| **Scalability** | Horizontal: consume more FB pages by scaling consumers; Kafka partitions + KEDA; stateless services |
| **Consistency** | At-least-once events with idempotent consumers; transactional outbox for store writes; no duplicate products |
| **Security** | OIDC (Keycloak), RBAC, secrets via KMS/Secret Manager, SSRF-safe media fetching, least-privilege IAM |
| **Cost** | LLM cost per product tracked & alertable; provider fallback; image CDN; lifecycle rules on media |
| **Observability** | OpenTelemetry traces, Prometheus metrics, Loki logs, Grafana dashboards, Sentry errors |
| **Portability** | 12-factor config; docker-compose dev parity with prod manifests; cloud-agnostic core |

### 2.3 Assumptions & constraints

- **OmranToys.store** exposes a REST API (WooCommerce `wc/v3` REST API, consumer key/secret) — assumed; adapters isolate this dependency.
- Facebook access: page owner/manager long-lived tokens (`pages_read_engagement`, `pages_manage_posts`) + webhook verification token. Group ingestion requires app review for `groups_access_member_info`-style permissions; the poller path works without it for pages.
- We process only pages/groups the tenant administers — this is a **compliance boundary** (see [§9](#9-security--compliance)).

---

## 3. Architecture principles

1. **Event-first, request-last.** The pipeline is a chain of async, idempotent consumers. Synchronous calls exist only for user-facing reads and controls (dashboard → BFF → services).
2. **Durable workflows for anything long-running or multi-step.** Temporal owns the pipeline; services stay simple and retry-safe.
3. **AI is a dependency, not an oracle.** Every LLM output carries confidence, a model/prompt version, and a provider; humans validate low-confidence outputs; evals gate prompt changes.
4. **Idempotency everywhere.** Every store mutation carries an idempotency key; every event carries an event ID; consumers deduplicate.
5. **Store is a plugin.** The commerce adapter pattern keeps the pipeline untouched if the store platform changes.
6. **No shared databases between services.** Each service owns its tables; cross-service reads happen through APIs or events (with read-only materialization where needed).
7. **Fail closed on data, fail open on AI.** Never publish without a validated product; always keep the raw post for re-processing with a newer model.
8. **Everything is reproducible.** Monorepo, pinned deps, Docker, IaC (Terraform), GitOps (Argo CD), golden LLM eval dataset.

---

## 4. Architecture overview — diagrams

Interactive viewer: **`docs/architecture-diagrams.html`** — static PNGs in **`docs/diagrams/`** (regenerate: `npm run diagrams`).

### 4.1 System context

![System context](diagrams/01-system-context.png)

```mermaid
flowchart LR
    M(["Merchant / Admin Team"])
    FB(["Facebook Pages & Groups"])
    ST(["OmranToys.store<br/>(WooCommerce)"])
    AI(["LLM Providers<br/>OpenAI - Anthropic - Gemini - vLLM"])
    OBS(["Observability<br/>Grafana - Prometheus - Sentry"])
    NOTIF(["Slack - Email"])

    subgraph PLATFORM["Omran AI Agent Platform"]
        direction LR
        DASH["Web Dashboard + API Gateway"]
        CORE["Core Pipeline<br/>Ingestion - AI Extraction - Enrichment<br/>Approval - Publishing - Sync"]
    end

    M -->|"monitors, approves, configures"| DASH
    FB -->|"Graph API webhooks & polling"| CORE
    CORE -->|"publish / update / disable products"| ST
    CORE -->|"structured extraction & embeddings"| AI
    CORE -->|"alerts on failures & approvals"| NOTIF
    CORE -.->|"telemetry"| OBS
    DASH -.->|"queries pipeline state"| CORE
```

### 4.2 Container / microservice view

![Container diagram](diagrams/02-container.png)

```mermaid
flowchart TB
    subgraph EDGE["Edge Layer"]
        CDN["CloudFront / CDN"]
        WAF["WAF + API Rate Limiting"]
        GW["api-gateway (NestJS BFF)"]
        UI["web-dashboard (Next.js)"]
    end

    subgraph SERVICES["Service Layer — Kubernetes Pods (auto-scaled)"]
        ING["facebook-ingestor<br/>webhooks + polling"]
        EXTR["ai-extractor<br/>LLM vision + structured output"]
        ENR["enricher<br/>normalize - classify - dedup - images"]
        ORCH["workflow-orchestrator<br/>Temporal worker + control API"]
        PUB["catalog-publisher<br/>commerce adapters"]
        SYNC["sync-service<br/>FB <-> store reconciliation"]
        NOTIF["notification-service"]
        ANALYTICS["analytics-service"]
    end

    subgraph DATA["Data & Event Plane"]
        KAFKA[("Kafka / Redpanda<br/>event bus")]
        PG[("PostgreSQL 16 + pgvector<br/>system of record")]
        REDIS[("Redis 7<br/>cache - rate limits - locks")]
        OBJ[("S3 / MinIO<br/>raw posts - media")]
        SEARCH[("OpenSearch<br/>(optional) search + dedup")]
        TEMP[("Temporal<br/>durable workflows")]
    end

    subgraph EXTERNAL["External Systems"]
        FBAPI[("Facebook Graph API")]
        STORE[("OmranToys.store<br/>WooCommerce REST API")]
        IDP[("Keycloak / OIDC")]
        LLMAPI[("LLM Providers")]
    end

    CDN --> UI
    WAF --> GW
    UI -->|"REST / JSON"| GW
    GW --> IDP
    GW --> ORCH
    GW --> ANALYTICS

    ING -->|"post.ingested"| KAFKA
    KAFKA --> EXTR
    EXTR -->|"product.extracted"| KAFKA
    KAFKA --> ENR
    ENR -->|"product.enriched"| KAFKA
    KAFKA --> ORCH
    ORCH --> PUB
    ORCH --> NOTIF
    ORCH --> SYNC
    PUB -->|"product.published"| KAFKA
    KAFKA --> ANALYTICS
    KAFKA --> NOTIF

    ING --> FBAPI
    PUB --> STORE
    SYNC --> STORE
    EXTR --> LLMAPI
    ENR --> LLMAPI

    ING --> OBJ
    EXTR --> OBJ
    ORCH --> PG
    ORCH --> TEMP
    ENR --> PG
    PUB --> PG
    SYNC --> PG
    ANALYTICS --> PG
    GW --> REDIS
    ING --> REDIS
    ENR --> SEARCH
```

### 4.3 End-to-end pipeline (sequence)

![Pipeline sequence](diagrams/03-pipeline-sequence.png)

```mermaid
sequenceDiagram
    autonumber
    actor Mer as Merchant
    participant FB as Facebook Graph API
    participant ING as facebook-ingestor
    participant K as Kafka (event bus)
    participant EX as ai-extractor
    participant EN as enricher
    participant OR as workflow-orchestrator (Temporal)
    participant AP as Web Dashboard (approval queue)
    participant PUB as catalog-publisher
    participant ST as OmranToys.store

    FB->>ING: webhook: post.created (or poller)
    ING->>K: post.ingested {postId, media, text}
    K->>OR: start ingest_post workflow
    OR->>EX: activity: download media + extract
    EX-->>OR: product draft + confidence scores
    OR->>EN: activity: normalize, classify, dedup
    EN-->>OR: enriched product (awaiting_approval)
    OR->>K: product.enriched
    OR->>AP: create human approval task
    alt Auto-approve (confidence > threshold and policy allows)
        OR-->>OR: mark approved
    else Human review
        AP->>OR: signal: approve / reject / edit
    end
    OR->>PUB: activity: publish_to_store (idempotent)
    PUB->>ST: POST /wc/v3/products + upload media
    ST-->>PUB: store product id
    PUB->>K: product.published {storeProductId}
    PUB-->>OR: store product id
    OR->>FB: (optional) comment with store link
    OR->>AP: task completed
    Mer->>AP: review dashboard / analytics
```

### 4.4 Deployment topology

![Deployment](diagrams/04-deployment.png)

```mermaid
flowchart TB
    subgraph DEV["Development — docker compose (local)"]
        D_UI["web-dashboard :3000"]
        D_GW["api-gateway :8080"]
        D_SVC["All services (hot reload)"]
        D_INFRA["Postgres - Redis - Redpanda - MinIO<br/>Temporal + UI - Keycloak - WireMock<br/>MailHog - Prometheus - Grafana"]
        D_UI --> D_GW --> D_SVC --> D_INFRA
    end

    subgraph PROD["Production — AWS eu-central-1 (3 AZs)"]
        subgraph VPC["VPC"]
            subgraph PRIV["Private subnets"]
                subgraph EKS["EKS (managed control plane)"]
                    NODES["Node groups + Karpenter"]
                    PODS["Pods (HPA/KEDA autoscaling)"]
                    ARGO[["Argo CD (GitOps)"]]
                end
                subgraph DATA2["Managed data plane"]
                    RDS[("RDS PostgreSQL + pgvector<br/>Multi-AZ - PITR")]
                    EL[("ElastiCache Redis Multi-AZ")]
                    MSK[("MSK / Redpanda (3 brokers)")]
                    S3B[("S3: raw posts + media<br/>versioned + lifecycle")]
                    TS[("Temporal Cloud or self-hosted")]
                end
            end
            subgraph PUB2["Public subnets"]
                ALB["ALB / WAF + Ingress-NGINX"]
                P_UI["web-dashboard"]
                P_GW["api-gateway"]
                ALB --> P_UI
                ALB --> P_GW
            end
        end
        subgraph EXT2["External"]
            FB2[("Facebook Graph API")]
            ST2[("OmranToys.store")]
            IDP2[("Keycloak / OIDC")]
            LLM2[("OpenAI / Anthropic / Gemini / vLLM")]
        end
        P_GW --> IDP2
        PODS --> RDS
        PODS --> EL
        PODS --> MSK
        PODS --> S3B
        PODS --> TS
        PODS --> FB2
        PODS --> ST2
        PODS --> LLM2
        OBS2["Observability: Prometheus - Grafana - Loki - Tempo - Sentry"]
        OBS2 -.-> PODS
    end

    DEV -->|"CI/CD: test, build, scan, push GHCR"| PROD
```

### 4.5 Data model

![Data model](diagrams/05-data-model.png)

Full DDL lives in `infra/db/migrations` (see [§7](#7-data-model--storage)).

---

## 5. Service catalog

Nine deployable services + two apps. **Language policy:** TypeScript for API/plumbing (one shared stack, rich ecosystem for webhooks/REST), Python for AI/ML (best-in-class LLM tooling). Every service: stateless, 12-factor, Dockerized, OTel-instrumented, owned data, own CI target.

| # | Service | Language / framework | Responsibility | Owns (DB tables) | Consumes | Emits / exposes |
|---|---|---|---|---|---|---|
| 1 | **facebook-ingestor** | TS · NestJS | Graph API webhooks (`/fb/webhook`), scheduled polling per page, rate-limit & backoff, raw post archive, post dedup, media reference discovery | `facebook_pages`, `facebook_posts` | — (external FB) | `post.ingested` |
| 2 | **ai-extractor** | Python · FastAPI | Media download to S3 (SSRF-safe), LLM text+vision extraction with **structured outputs**, per-field confidence, provider fallback & cost metering | `extractions` | `post.ingested` | `product.extracted`, `ai.usage` |
| 3 | **enricher** | Python · FastAPI | Normalize price/units (AR/EN), HTML sanitize, category/attribute mapping vs store taxonomy, brand matching, image processing (resize/compress/background), **semantic dedup** (pgvector), validation rules | `products` (draft side), `product_versions` | `product.extracted` | `product.enriched`, `product.deduplicated` |
| 4 | **workflow-orchestrator** | TS · Temporal SDK | Defines/executes `ingest_post` durable workflow; human-task state machine (approve/reject/edit via signals); activity orchestration; exposes control API (`/workflows`, `/approvals`) | `approval_tasks`, `workflow_runs` | `product.enriched` (+ HTTP control) | `product.approved`, `product.rejected`, `product.edited` |
| 5 | **catalog-publisher** | TS · NestJS | Commerce adapter (WooCommerce first); idempotent create/update/disable, media upload, category/tag mapping, stock sync; transactional outbox for reliability | `store_mappings`, `publish_jobs`, `outbox` | `product.approved` | `product.published`, `product.publish_failed` |
| 6 | **sync-service** | TS · NestJS | Bidirectional FB↔store sync: post edits/deletes, store webhooks, scheduled reconciliation, drift reports | `sync_jobs` | `post.updated`, `post.deleted`, `store.product_changed` | `product.updated`, `product.disabled`, `sync.report` |
| 7 | **notification-service** | TS · Node | Slack/email/in-app alerts: approval requests, publish results, failures, daily digest | `notifications` | `*.approved`, `*.rejected`, `*.published`, `*.publish_failed`, `*.deleted` | — |
| 8 | **analytics-service** | Python · FastAPI | Event aggregation, KPIs (posts→products conversion, AI cost/product, latency, error rates), report API | `analytics_rollups` (from `ai_usage` etc.) | all pipeline events | REST `/analytics/*` |
| 9 | **api-gateway (BFF)** | TS · NestJS | AuthN (OIDC/JWT via Keycloak), RBAC, route fan-out to services, rate limiting, dashboard data composition, audit of user actions | — (reads via APIs) | — | REST `/api/*` |
| 10 | **web-dashboard** | TS · Next.js | Merchant UI: live feed, approval queue, page & policy config, product library, analytics, audit log | — | REST via BFF | UI |

### 5.1 Scaling profile

| Service | Bottleneck | Scale mechanism |
|---|---|---|
| facebook-ingestor | FB rate limits, I/O | 1–3 replicas; Redis-based token bucket per page; poller partitioned by `page_id` |
| ai-extractor | LLM TPM/RPM, media download | KEDA `ScaledObject` on `kafka` lag (consumer group `ai-extractor`); provider-queue isolation |
| enricher | CPU (image ops), DB | HPA on CPU/memory; image ops offloaded to sidecar worker pool |
| workflow-orchestrator | Temporal task throughput | HPA on Temporal task-queue backlog metric (Temporal exposes `temporal_workflow_task_queue_backlog`) |
| catalog-publisher | store API rate limits | Worker concurrency bounded by per-store token bucket; retries with jitter |
| sync-service | store + FB API | Cron-driven batch (K8s CronJob) + webhook path (deployment) |

---

## 6. Communication design

### 6.1 Async events (Kafka / Redpanda)

Topics are **versioned** (`<domain>.<event>.v1`), compacted where state matters, partitioned for ordering:

| Topic | Key | Payload (pointer) | Producers | Consumers |
|---|---|---|---|---|
| `post.ingested.v1` | `pageId` | `{postId, pageId, rawUri, mediaCount, postedAt, dedupHash}` | facebook-ingestor | ai-extractor, analytics |
| `product.extracted.v1` | `productId` | `{productId, postId, draft, confidence, model, promptVersion}` | ai-extractor | enricher, analytics |
| `product.enriched.v1` | `productId` | `{productId, normalized, dedupInfo, status}` | enricher | workflow-orchestrator, analytics |
| `product.approved.v1` | `productId` | `{productId, workflowId, approvedBy, policy}` | workflow-orchestrator | catalog-publisher, notification, analytics |
| `product.rejected.v1` | `productId` | `{productId, reason, approvedBy}` | workflow-orchestrator | notification, analytics |
| `product.published.v1` | `productId` | `{productId, storeProductId, storeUrl, mediaRefs}` | catalog-publisher | notification, sync, analytics |
| `product.publish_failed.v1` | `productId` | `{productId, errorClass, attempt, willRetry}` | catalog-publisher | notification, analytics |
| `product.updated.v1` / `product.disabled.v1` | `productId` | `{productId, diff, trigger}` | sync-service | notification, analytics |
| `store.product_changed.v1` | `storeProductId` | `{storeProductId, kind, changedFields}` | sync-service (webhook) | sync-service |
| `ai.usage.v1` | `productId` | `{provider, model, tokensIn, tokensOut, costUsd, latencyMs}` | ai-extractor | analytics |
| `audit.event.v1` | `actorId` | `{action, resource, payload, at}` | all (via outbox) | audit store, analytics |

**Schema & contract rules**
- Schemas live in `packages/contracts/events/*.schema.json` (JSON Schema, draft-07) — single source of truth; validated on both producer (send) and consumer (ingest) sides.
- **Backward compatibility:** consumers must accept `x-` unknown fields; producers bump `v{n}` for breaking changes and run dual-write during migration (see [§15.6](#156-deploying-a-breaking-event-schema)).
- Topic config: `retention.ms = 7d` for pipeline topics, `cleanup.policy=compact` for `store_mappings`-state topics, `min.insync.replicas=2` in prod.

### 6.2 Reliability — outbox, at-least-once, idempotency

```mermaid
flowchart LR
    subgraph PUB["catalog-publisher"]
        A[product.approved<br/>consumer] --> B[(Postgres<br/>publish_jobs + outbox)]
        B --> C[outbox-worker<br/>polls + publishes]
    end
    C -->|"product.published / publish_failed"| K[Kafka]
    K --> D[sync-service<br/>dedup by eventId]
    K --> E[notification-service<br/>dedup by eventId]
```

- **Transactional outbox** in every service that both mutates its DB *and* publishes (catalog-publisher, sync-service, orchestrator). The DB commit and the outbox row are one transaction; a background worker forwards to Kafka with `eventId`; consumers dedupe on `eventId` (unique index).
- **Idempotency for store writes:** `publish_jobs.idempotency_key = sha256(pageId + postId + productVersion)`; the WooCommerce adapter stores it in `meta_data._omran_idempotency_key` and treats a matching existing product as success (fetch → compare → update).
- **Retries:** Temporal activities retry with exponential backoff (initial 1 s, max 5 min, jitter 0.2) + dead-letter after 5 attempts into `*.dlq` topics; DLQ replay UI in dashboard (admin).
- **Consumers:** committed offsets only after successful processing; poisoned messages (schema invalid) go to `*.dead` topics, never crash the group.

### 6.3 Synchronous APIs

| Endpoint (via BFF) | Service | Purpose |
|---|---|---|
| `POST /api/approvals/:id/approve` · `reject` · `edit` | workflow-orchestrator | Human decisions → Temporal signals |
| `GET /api/approvals?status=awaiting&page=` | workflow-orchestrator | Approval queue (projected from Postgres) |
| `GET /api/pipeline/runs/:workflowId` | workflow-orchestrator | Workflow detail/step timeline |
| `GET /api/analytics/overview?from=&to=` | analytics-service | KPI dashboard |
| `GET/POST/PATCH /api/pages`, `/api/policies`, `/api/ai/settings` | api-gateway → config store | Tenant configuration |
| `POST /api/products/:id/republish` · `retry-dlq` | api-gateway → orchestrator/publisher | Manual ops from dashboard |

**Internal service-to-service** calls are only these user-facing reads; everything else is event-driven. Optional high-throughput path (AI gateway) can switch to **gRPC** when > 50 RPS (documented in ADR-005).

---

## 7. Data model & storage

![Data model](diagrams/05-data-model.png)

### 7.1 Entities (PostgreSQL 16 + pgvector)

| Table | Key fields | Notes |
|---|---|---|
| `facebook_pages` | `page_id UK`, `name`, `access_token_ref` (Secret Manager ref, never raw), `enabled`, `poller_config` | 1 row per connected page/group |
| `facebook_posts` | `fb_post_id UK`, `page_id FK`, `raw_meta jsonb`, `text_content`, `media_count`, `posted_at`, `status` (`pending/extracted/enriched/published/skipped`) | Unique on `(page_id, fb_post_id)` |
| `extractions` | `post_id FK`, `payload jsonb`, `confidence float`, `model`, `prompt_version` | Append-only; every run versioned |
| `products` | `post_id FK`, `title`, `description`, `sku UK`, `price decimal`, `currency`, `status`, `attributes jsonb`, `embedding vector(1536)` (pgvector) | Draft → approved → published lifecycle |
| `product_versions` | `product_id FK`, `diff jsonb`, `editor`, `created_at` | Full history (AI + human edits) |
| `stores` | `code UK`, `kind` (`woocommerce`/`shopify`/…), `config_ref` | Multi-store ready |
| `store_mappings` | `product_id FK`, `store_id FK`, `store_product_id UK`, `store_status`, `last_synced_at` | The bridge between platform product and store product |
| `approval_tasks` | `product_id FK`, `assignee_id FK`, `state`, `ai_confidence`, `due_at` | Backing store for the dashboard queue |
| `publish_jobs` | `product_id FK`, `post_id FK`, `state`, `request jsonb`, `response jsonb`, `idempotency_key UK` | Idempotent publish ledger |
| `sync_jobs` | `product_id FK`, `store_mapping_id FK`, `direction`, `state`, `diff jsonb`, `ran_at` | Bidirectional sync ledger |
| `users` | `email UK`, `role`, `keycloak_sub UK` | Roles: `admin` / `approver` / `viewer` / `developer` |
| `audit_events` | `actor_id FK`, `product_id FK`, `action`, `payload jsonb` | Immutable; append-only via outbox |
| `ai_usage` | `product_id FK`, `provider`, `model`, `tokens_in/out`, `cost_usd` | Cost attribution per product |

**Migrations:** `infra/db/migrations/*.sql` — sequential, checksummed, applied by a dedicated migration Job (Flyway-style runner) before release, never inside app startup.

### 7.2 Object storage (S3 / MinIO)

```
s3://omran-media/
  raw/{pageId}/{postId}/post.json          # raw Graph API payload (evidence)
  raw/{pageId}/{postId}/attachments/*      # original downloads
  media/{pageId}/{postId}/{n}.webp         # processed product images
  media/{pageId}/{postId}/main.webp        # canonical cover image
  thumb/{pageId}/{postId}/{n}_256.webp     # CDN thumbnails
```
- Bucket lifecycle: `raw/` 90 days, `media/` 365 days, versioning ON, server-side encryption.
- Media served via CloudFront/S3 presigned URLs; public product images via the store CDN.

### 7.3 Redis (cache / coordination)

- API gateway: session/JWT-cache, per-client rate-limit counters.
- Ingestor: per-page token buckets (FB rate limit), webhook dedup short-window (30 s) before DB unique check.
- Catalog publisher: per-store API token bucket.
- Locks: cross-service distributed mutex for reconciliation jobs (`SET NX EX`).

### 7.4 OpenSearch (optional, v2)

- Full-text search across the product library + post archive; semantic keyword hybrid search.
- **Not required for v1** — pgvector + Postgres trigram cover the v1 dedup & search needs. Enable when the library exceeds ~100k products or dashboard search latency targets demand it.

---

## 8. AI / LLM subsystem

### 8.1 Architecture

```mermaid
flowchart LR
    subgraph APP["ai-extractor / enricher"]
        CALLER[Extraction & classification pipelines]
        GW[LLM Provider Router]
    end
    subgraph PROVIDERS["Providers (ordered fallback chain)"]
        P1["OpenAI GPT-4o / gpt-5 series"]
        P2["Anthropic Claude"]
        P3["Google Gemini"]
        P4["Local vLLM (Llama/Qwen) — fallback + privacy"]
    end
    E["Embedding model<br/>(text-embedding-3-small / BGE)"]
    DB[("pgvector")]

    CALLER --> GW
    GW --> P1 & P2 & P3 & P4
    GW --> E --> DB
```

### 8.2 Design points

1. **Structured outputs, not free text.** Extraction prompt enforces a JSON Schema (same contract as `product.extracted.v1`), using provider-native structured output modes (OpenAI `response_format: json_schema`, Anthropic tool-use, Gemini `responseSchema`). Pydantic validates; **schema-invalid responses trigger one corrective retry, then a deterministic parser fallback (regex price/name extraction), never blind acceptance.**
2. **Per-field confidence.** The model returns `confidence` per field; fields below threshold are surfaced to the human reviewer, not silently dropped.
3. **Prompt/version governance.** Prompts are versioned artifacts in `packages/ai-prompts/` (not string literals in code); every extraction records `prompt_version` + model + provider. Prompt changes must pass the **eval suite** (`docs/evals.md`): golden dataset of ~300 real anonymized FB posts with expected products; quality gates: field accuracy ≥ 95%, price accuracy ≥ 99%, category accuracy ≥ 92%, hallucination rate (fields not in source) ≤ 0.5%.
4. **Provider routing & cost control.** Primary provider per task with ordered fallback on rate-limit/5xx; circuit breaker (opens after N consecutive failures); per-product token & cost budget (kill switch if a product exceeds, e.g., 200k tokens); monthly cost dashboards from `ai.usage` events. Local vLLM serves as the privacy/overflow tier.
5. **Embeddings & semantic dedup.** Product canonical text → embedding → nearest neighbors in pgvector (`cosine_distance < 0.15` → duplicate candidate) → LLM pairwise verdict on top-3 candidates → policy decides: *skip*, *update price/stock*, or *create with "duplicate-of" link*. Configurable per page.
6. **Vision.** Images are downscaled to ≤ 2,048 px before being sent to vision models (cost/speed); text extraction from images (e.g., price in photo) is a second vision pass only if the caption lacks a price.
7. **Evals in CI.** `npm run evals` runs the harness on every PR touching prompts/models; results are committed as artifacts and enforced by CI on the `ai-prompts` path.

---

## 9. Security & compliance

| Area | Controls |
|---|---|
| **Identity** | Keycloak (OIDC) at the edge; BFF exchanges tokens; RBAC roles (`admin`, `approver`, `viewer`, `developer`); service accounts per pod (IRSA) with scoped IAM roles |
| **Network** | Private subnets for services & data; egress via NAT only; NetworkPolicies default-deny; mTLS optional (Istio/linkerd) phase 2; ALB + AWS WAF (SQLi/XSS/rate rules) at ingress |
| **Secrets** | Never in env files or images: AWS Secrets Manager via External Secrets Operator (ESO) into pods; Facebook tokens referenced by ARN, rotated by Lambda; SOPS for repo-level secrets |
| **Facebook API compliance** | Only pages the tenant owns/manages; long-lived tokens scoped to minimum permissions; webhook secret verification (HMAC) on every callback; honoring FB rate limits & Platform Terms (no scraping of third-party content); opt-out per post type |
| **Store API** | Credentials scoped to products+media only (no customer-data access); all writes audit-logged; rate-limit bucket per store |
| **SSRF protection** | Media fetch from FB URLs is pinned to allowed hosts (Graph API CDN domains), no redirects to internal ranges, size limits (≤ 20 MB), content-type allowlist, download through a sidecar with egress proxy |
| **Data protection** | Encryption at rest (RDS KMS, S3 SSE, MSK TLS), in transit (TLS 1.3 everywhere), PII minimization (store only what's needed for products), 90-day raw retention, deletion API for post/product data |
| **Audit** | Every AI and human action lands in `audit_events` via outbox (tamper-evident: hash-chain of event hashes); dashboard read-only audit explorer for admins |

---

## 10. Observability & reliability

### 10.1 Pillars

- **Metrics** — Prometheus (service endpoints + kube-state + Kafka consumer lag + Temporal). Key SLOs:
  - Post → draft ≤ 90 s p95 (pipeline freshness)
  - Approval → live product ≤ 15 s p95 (publish latency)
  - Extraction success ≥ 99% of ingested posts; publish success ≥ 99.5% of approved products
  - AI cost per product ≤ budget; alert when > 2× 7-day average
- **Logs** — structured JSON via stdout → Loki (`{app, env, trace_id}`), 30-day retention; sensitive fields redacted by policy.
- **Traces** — OpenTelemetry SDK (auto-instrumentation + manual spans around Temporal activities, Kafka produce/consume, LLM calls); Jaeger/Tempo backend; trace sampling 10% (100% for errors).
- **Errors** — Sentry for app exceptions + AI provider failures, deduped, with release mapping.
- **Dashboards** (Grafana, provisioned): Pipeline Health, Approval Queue, AI Cost & Quality, Store Sync Drift, Kafka Lag, Temporal Backlog.
- **Alerts** (Alertmanager → Slack/email): `publish_failed` rate spike, DLQ depth > 0 for 15 min, consumer lag > 10k, LLM cost anomaly, store API 5xx > 1% over 10 min, workflow stuck > 1 h.

### 10.2 Reliability mechanisms

- Temporal = retries, backoff, saga compensation (on publish failure → revert store mutation where possible, else mark `needs_manual`).
- Kafka = at-least-once + idempotent consumers; DLQ + replay tooling.
- RDS = Multi-AZ, PITR (35 days), automated snapshots; S3 versioning for media/raw.
- Chaos drills (phase 2): kill a broker, a consumer group, simulate store API outage — validate degraded modes.
- Runbooks: `docs/runbook.md` (DLQ replay, stuck workflow, store webhook outage, LLM provider degradation, token rotation, DR failover).

---

## 11. Folder structure

```
omran-ai-agent/                                   # monorepo root
├── README.md                                     # quickstart & pointers
├── Makefile                                      # dev/CI entrypoints
├── .env.example                                  # documented environment template
├── .gitignore  .editorconfig  .nvmrc  .node-version
│
├── apps/
│   └── web-dashboard/                            # Next.js merchant dashboard
│       ├── app/                                  #   App Router pages (feed, approvals, library,
│       │                                         #   analytics, settings, audit)
│       ├── components/  lib/  tests/
│       ├── next.config.mjs  Dockerfile  package.json
│       └── README.md
│
├── services/                                     # deployable microservices (one dir each)
│   ├── api-gateway/            # NestJS BFF — auth, RBAC, routing, rate limits
│   ├── facebook-ingestor/      # NestJS — Graph API webhooks + pollers + raw archive
│   ├── ai-extractor/           # FastAPI — LLM extraction (text+vision), provider router
│   ├── enricher/               # FastAPI — normalize/classify/images/dedup (pgvector)
│   ├── workflow-orchestrator/  # Temporal workers + control API + human tasks
│   ├── catalog-publisher/      # NestJS — commerce adapters + outbox + idempotent publish
│   ├── sync-service/           # NestJS — FB↔store sync, webhooks, reconciliation
│   ├── notification-service/   # Node — Slack/email/in-app notifications
│   └── analytics-service/      # FastAPI — KPIs, cost tracking, report API
│       # each service contains: src/ tests/ Dockerfile package.json|pyproject.toml
│       # openapi.yaml README.md
│
├── packages/                                     # shared internal libraries
│   ├── contracts/                                # event JSON Schemas + Kafka topic registry
│   │   └── events/*.schema.json
│   ├── commerce-core/                            # CommerceAdapter interface + WooCommerce/Shopify
│   ├── ai-prompts/                               # versioned prompt artifacts + eval harness config
│   ├── config/                                   # typed env/config loaders (TS + Python)
│   └── observability/                            # OTel init, logging, metrics helpers
│
├── infra/
│   ├── docker/
│   │   ├── compose/                              # docker-compose files (dev full stack)
│   │   └── images/                               # base images (node, python, tools)
│   ├── db/migrations/                            # SQL migrations (all services, ordered)
│   ├── k8s/
│   │   ├── helm/omran/                           # umbrella Helm chart (see §15)
│   │   └── namespaces/                           # bootstrap manifests
│   ├── terraform/                                # AWS IaC: VPC, EKS, RDS, MSK, S3, IAM
│   ├── monitoring/
│   │   ├── prometheus/  grafana/  loki/  tempo/
│   │   └── otel-collector.yaml
│   ├── mock/                                     # WireMock: facebook-graph + omran-store (dev)
│   └── keycloak/realm.json                       # dev realm: clients, roles, users
│
├── scripts/
│   ├── generate-diagrams.mjs                     # renders docs/diagrams + HTML viewer
│   ├── bootstrap-dev.sh                          # one-command local setup
│   └── dlq-replay.sh                             # ops helper
│
├── .github/workflows/                            # ci.yml, cd.yml, evals.yml, security.yml
│
└── docs/
    ├── architecture.md                           # this document
    ├── architecture-diagrams.html                # interactive diagram viewer
    ├── diagrams/                                 # PNG + SVG exports
    ├── adr/                                      # architecture decision records
    ├── evals.md                                  # LLM evaluation harness spec
    ├── runbook.md                                # operational runbooks
    └── api/                                      # OpenAPI specs per service
```

---

## 12. Technology stack

| Layer | Technology | Version (pin) | Rationale |
|---|---|---|---|
| **Runtime — TS** | Node.js (LTS) + TypeScript 5 | Node 22 | Shared stack for API/web; strong webhook ecosystem |
| **Runtime — Python** | Python | 3.12 | Best LLM/data tooling (Pydantic, FastAPI) |
| **Web (TS)** | NestJS 10 (BFF/services), Express under the hood | pinned in lockfile | Opinionated DI, modular, Kafka/REST integrations |
| **Web (Python)** | FastAPI + Pydantic v2 + uvicorn | pinned | Async, OpenAPI-first, Pydantic structured validation |
| **Frontend** | Next.js 14 (App Router) + Tailwind CSS + TanStack Query + shadcn/ui | pinned | SSR/SEO for public pages, rich interactive dashboard |
| **Workflow engine** | Temporal (TS SDK) | 1.25+ | Durable execution, retries, human-task signals, built-in visibility |
| **Event bus** | Apache Kafka (KRaft) — Redpanda drop-in; managed: MSK / Confluent | Kafka 3.8 | Industry standard, replay, partitioning, ecosystem |
| **System of record** | PostgreSQL | 16 + `pgvector` 0.7 | Relational + semantic search in one engine |
| **Cache / coordination** | Redis | 7.2 | Rate limits, locks, sessions |
| **Object storage** | S3-compatible (AWS S3 / MinIO / Cloudflare R2) | — | Raw archive + media; versioned |
| **Search (optional)** | OpenSearch | 2.x | Full-text + semantic when library scales past v1 |
| **LLM providers** | OpenAI, Anthropic, Google Gemini, self-hosted vLLM | per-provider pinned | Fallback chain, cost routing, evals |
| **Embeddings** | OpenAI `text-embedding-3-small` / BGE (local) | pinned | pgvector dedup + search |
| **Identity** | Keycloak (OIDC) — managed (Auth0) optional | Keycloak 25 | Self-hosted, realm import in dev |
| **API gateway edge** | AWS ALB + WAF → Ingress-NGINX → BFF | — | WAF, TLS termination, rate limiting |
| **Observability** | OpenTelemetry Collector, Prometheus, Grafana, Loki, Tempo, Sentry | pinned | OTel-first, one collector sidecar pattern |
| **CI/CD** | GitHub Actions, Docker Buildx, Trivy, GHCR, Argo CD, Argo Image Updater | — | Build → scan → sign → GitOps deploy |
| **IaC** | Terraform + AWS provider, Helm 3 | TF ≥ 1.9 | EKS/RDS/MSK/S3 declarative; Helm for app release |
| **Kubernetes** | EKS (managed) | 1.30+ | Managed control plane, Karpenter for scaling |
| **Messaging consumer scaling** | KEDA | 2.14 | Kafka-lag-driven autoscaling of consumers |
| **Media processing** | sharp / Pillow + remove.bg (optional) | pinned | In-enclave image pipeline |

---

## 13. Environment configuration

**Twelve-factor config.** Environments: `local` (compose), `ci`, `staging`, `prod`. Template: [`.env.example`](../.env.example) — every variable documented with a sensible default; secrets are never stored in env files in non-local environments (ESO → Secrets Manager).

| Variable group | Examples |
|---|---|
| App | `APP_ENV`, `LOG_LEVEL`, `SERVICE_NAME`, `PORT`, `OTEL_EXPORTER_OTLP_ENDPOINT` |
| Kafka | `KAFKA_BROKERS`, `KAFKA_TOPIC_PREFIX`, `KAFKA_GROUP_ID`, `KAFKA_SASL_*` |
| Postgres | `POSTGRES_URL` (per service), `DB_POOL_SIZE` |
| Redis | `REDIS_URL` |
| Object storage | `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET_RAW`, `S3_BUCKET_MEDIA`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` |
| Temporal | `TEMPORAL_ADDRESS`, `TEMPORAL_NAMESPACE`, `TEMPORAL_TLS_*`, `TEMPORAL_TASK_QUEUE` |
| Facebook | `FB_APP_ID`, `FB_APP_SECRET`, `FB_GRAPH_VERSION=v20.0`, `FB_VERIFY_TOKEN`, `FB_PAGE_ACCESS_TOKEN`, `FB_PAGE_IDS` |
| Store | `STORE_API_URL`, `STORE_API_KEY`, `STORE_API_SECRET`, `STORE_API_VERSION=wc/v3`, `STORE_DEFAULT_CATEGORY`, `STORE_CURRENCY=EGP` |
| LLM | `LLM_PRIMARY_PROVIDER`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `LLM_FALLBACK_CHAIN`, `LLM_EXTRACTION_MODEL`, `LLM_CLASSIFICATION_MODEL`, `LLM_EMBEDDING_MODEL`, `LLM_MAX_TOKENS_PER_PRODUCT` |
| Pipeline policy | `AUTO_APPROVE_CONFIDENCE_THRESHOLD=0.95`, `APPROVAL_TIMEOUT_HOURS=72`, `DEDUP_COSINE_THRESHOLD=0.15`, `DEDUP_POLICY=update_price` |
| Auth | `KEYCLOAK_URL`, `KEYCLOAK_REALM`, `KEYCLOAK_CLIENT_ID`, `KEYCLOAK_JWKS_URL` |
| Notifications | `SLACK_WEBHOOK_URL`, `SMTP_HOST`, `SMTP_FROM` |
| Analytics | `ANALYTICS_RETENTION_DAYS=400` |

---

## 14. Docker architecture

### 14.1 Dev stack (`docker compose up`)

Full parity stack for local development — infra first, app services under the `app` profile:

```yaml
services:
  # ── Infrastructure (always up) ────────────────────────────────
  postgres:     pgvector/pgvector:pg16      # schema + pgvector
  redis:        redis:7-alpine
  redpanda:     redpanda/redpanda:v24.x     # Kafka-compatible broker (dev)
  kafka-ui:     provectuslabs/kafka-ui      # topic explorer
  temporal:     temporalio/auto-setup:1.25  # server + UI (postgres-backed)
  minio:        minio/minio                 # S3-compatible object store
  minio-init:   minio/mc                    # creates buckets
  keycloak:     keycloak/keycloak:25        # realm auto-import
  mailhog:      mailhog/mailhog             # capture notification emails
  mock-fb:      wiremock/wiremock           # Facebook Graph API stub
  mock-store:   wiremock/wiremock           # OmranToys.store (WooCommerce) stub
  otel:         otel/opentelemetry-collector-contrib
  prometheus:   prom/prometheus
  grafana:      grafana/grafana
  loki:         grafana/loki

  # ── Application (profile: app) ─────────────────────────────────
  api-gateway, facebook-ingestor, ai-extractor, enricher,
  workflow-orchestrator, catalog-publisher, sync-service,
  notification-service, analytics-service, web-dashboard
  # each: build ./services/<name>, hot-reload volume mounts,
  #       depends_on infra with healthchecks
```

**Why Redpanda in dev:** single binary, no ZooKeeper, drop-in Kafka API — identical topics/consumer semantics to prod MSK. **WireMock** stubs both Facebook Graph API and the WooCommerce API so the whole pipeline runs end-to-end with zero external credentials (`make dev` → real posts flow from stub to published products in the stub store). **Temporal** runs with its UI on `:8088` and `temporal` CLI available for workflow debugging.

### 14.2 Production images

- Multi-stage `Dockerfile` per service: builder (pnpm/turbo or pip) → slim runtime (`node:22-alpine` / `python:3.12-slim`), **non-root user**, `HEALTHCHECK`, distroless for Python where feasible.
- Images: `ghcr.io/omran/omran-ai-agent/<service>:<git-sha>` — immutable, reproducible, signed (cosign, phase 2); Trivy-scanned in CI (fail on critical/high).
- Base images pinned by digest; Dependabot/Renovate opens PRs for upgrades.

### 14.3 Docker compose files

| File | Purpose |
|---|---|
| `infra/docker/compose/docker-compose.yml` | Full dev stack (infra + `--profile app` services) |
| `infra/docker/compose/docker-compose.observability.yml` | Optional heavy observability (Grafana/Loki/Tempo) |
| `infra/docker/compose/docker-compose.e2e.yml` | CI: services + mocks + test runner, one command |

---

## 15. Production deployment plan

### 15.1 Environment topology

| Environment | Infra | Deploy trigger | Purpose |
|---|---|---|---|
| `local` | docker compose | — | Developer inner loop |
| `ci` | ephemeral (compose in GH Actions) | PR | Tests, evals, image build/scan |
| `staging` | EKS (small, 2–3 nodes), RDS single-AZ, Redpanda 1×, Temporal Cloud sandbox | merge to `main` (auto) | Integration, UAT, load tests |
| `prod` | EKS multi-AZ, RDS Multi-AZ, MSK 3-AZ, Temporal Cloud | promotion from staging (tagged release) | Live traffic |

### 15.2 Infrastructure-as-Code (Terraform)

`infra/terraform/` provisions (see [README](../infra/terraform/README.md) for full list):

- **Networking:** VPC (3 AZs, public/private subnets, NAT GWs, VPC Endpoints for S3/SecretsManager/ECR)
- **EKS:** managed control plane + node groups (on-demand base + **Karpenter** for burst/spot), Cluster Autoscaler for CronJobs; IRSA per service
- **Data:** RDS PostgreSQL 16 (Multi-AZ, PITR, `pgvector` extension), ElastiCache Redis (cluster mode, Multi-AZ), **MSK** (3 brokers × 3 AZs, tiered storage) *or* Redpanda on EC2/Helm (cost-optimized), S3 buckets (versioned, lifecycle, SSE-KMS), OpenSearch (optional)
- **Edge:** ACM certs, Route53, WAF (rate-limit + managed rules), ALB
- **Identity:** Keycloak on EKS (or Auth0 managed), Secrets Manager + ESO
- **State:** remote `s3://omran-tfstate` + DynamoDB locking; workspaces per env; drift detection in CI (`terraform plan` on PR)

### 15.3 Helm chart (`infra/k8s/helm/omran`)

Umbrella chart installing all 10 components from `values-{env}.yaml`:

| Template | Content |
|---|---|
| `deployment.yaml` | one per component (replicas, resources, probes, env from ConfigMap/ESO secrets) |
| `service.yaml` / `ingress.yaml` | ClusterIP + Ingress-NGINX routes (`/` dashboard, `/api` BFF), TLS via cert-manager |
| `hpa.yaml` | CPU/memory HPA for API-ish services |
| `keda-scaledobject.yaml` | Kafka-lag scalers for consumers (ai-extractor, enricher, sync) + Temporal backlog scaler for orchestrator |
| `pdb.yaml` | minAvailable across AZs for stateful-of-criticals |
| `networkpolicy.yaml` | default-deny, allow egress to DB/brokers only |
| `cronjob.yaml` | reconciliation + analytics rollups + raw-retention cleanup |
| `servicemonitor.yaml` | Prometheus scrape configs |
| `job.yaml` | DB migrations (pre-install hook) |
| `external-secrets.yaml` | ESO `ExternalSecret` refs |

### 15.4 CI/CD pipeline

```mermaid
flowchart LR
    PR[PR] --> CI1[ci.yml: lint, typecheck, unit, evals]
    CI1 --> CI2[buildx multi-arch images]
    CI2 --> CI3[Trivy scan + SBOM + sign]
    CI3 --> GHCR[(GHCR ghcr.io/omran/*)]
    MAIN[merge to main] --> STG[deploy to staging via Argo CD]
    STG --> TAG[tag vX.Y.Z]
    TAG --> PRD[promote to prod: Argo CD + Image Updater]
    PRD --> SLACK[notify + smoke tests]
```

- **`ci.yml`** (every PR): pnpm install (frozen lockfile), lint+format, unit tests (vitest/pytest), build, `docker buildx` multi-arch (amd64/arm64), Trivy scan (fail on CRITICAL), SBOM (syft), publish `:sha` + `:latest` tags; LLM **eval suite** on `packages/ai-prompts/**` changes; dependency-review.
- **`cd.yml`**: on merge to `main` → Argo CD auto-syncs `staging`; on release tag → Argo Image Updater annotates prod manifests; rollout strategy **blue-green for web/BFF** (Ingress canary), **rolling + PDB for consumers** (drain-before-terminate via `lifecycle.preStop` sleep + Kafka rebalance awareness).
- **Migrations:** migration Job runs as pre-install Helm hook, gated by `app.kubernetes.io/version`; backward-compatible migrations only (expand → migrate → contract).

### 15.5 Scaling & capacity

| Component | Baseline (staging → prod) | Autoscale |
|---|---|---|
| api-gateway / web | 2 → 3+ replicas, 250 mCPU each | HPA (CPU 70%) |
| facebook-ingestor | 1 → 3 replicas | HPA; poller partitions by page |
| ai-extractor / enricher | 2 → 6+ replicas | **KEDA**: Kafka lag > 500 msgs, max 30 |
| workflow-orchestrator | 2 → 5 replicas | KEDA: Temporal task backlog |
| catalog-publisher / sync | 2 → 4 replicas | HPA + store rate-limit aware |
| RDS | db.t4g.medium → db.r7g.large + reader | read-replica for analytics; RDS autoscaling on storage |
| MSK | 1×3 → 3×3 brokers | partition count planned for 50 topics × 12 partitions |
| Karpenter | — | burst nodes for CronJobs & media processing |

**Estimated prod footprint:** ~60 pods / ~12 vCPU / ~40 GB RAM baseline; LLM cost dominated by extraction (estimate $0.02–$0.06 per product at GPT-4o-class pricing with image pass; ~$100–$300/mo at 5k products — alertable via `ai_usage` rollups).

### 15.6 Operational practices

- **Releases:** semantic tags; changelog auto-generated; release notes include migration + manual-test checklists.
- **Feature flags** (config-driven, `packages/config`): new extraction prompts, auto-approve thresholds, adapter changes — kill-switchable without deploy.
- **Breaking event schema rollout:** publish `v2` alongside `v1` (dual-write), migrate consumers, then drop `v1` after retention window.
- **Backup/DR:** RDS PITR (35 d) + nightly snapshot cross-region; S3 versioning + cross-region replica for `raw/`; EKS state in Git (Argo CD self-heals); **RTO ≤ 4 h, RPO ≤ 15 min** (replay Kafka from S3 backup if needed); DR region warm standby (phase 2).
- **On-call:** PagerDuty from Alertmanager; runbook links in every alert; weekly game-day rotations.

---

## 16. Phased delivery roadmap

| Phase | Scope | Exit criteria |
|---|---|---|
| **0 — Foundation (wk 1–2)** | Monorepo, contracts, compose stack, mocks, CI, observability | `make dev` runs full pipeline against mocks; CI green |
| **1 — MVP pipeline (wk 3–6)** | ingestor (poll), extractor (1 provider), enricher (basic normalize + dedup), orchestrator (approve/reject), publisher (WooCommerce), dashboard (queue + feed) | 100 real posts → 90%+ auto-publish with human review; zero duplicates |
| **2 — Robustness (wk 7–10)** | webhooks, AR/EN pricing, image pipeline, provider fallback + cost control, notifications, reconciliation, analytics v1 | SLOs met on staging load test; runbooks written |
| **3 — Scale & hardening (wk 11–14)** | KEDA scaling, MSK/RDS prod sizing, security review (pen-test), chaos drills, DR | Prod launch; 99.9% availability observed 2 weeks |
| **4 — Growth (q2+)** | multi-store adapters (Shopify), OpenSearch, group ingestion (app-review gated), auto-commenting on FB posts, A/B eval-driven prompt auto-tuning | 500 pages without ops growth |

---

## 17. ADRs & related documents

| Doc | Summary |
|---|---|
| [ADR-001 — Monorepo & service boundaries](adr/001-monorepo-and-service-boundaries.md) | Why one repo, nine services, ownership rules |
| [ADR-002 — Event-driven architecture with Kafka](adr/002-event-driven-with-kafka.md) | Topics, ordering, at-least-once, outbox; why not REST choreography |
| [ADR-003 — Temporal for workflow orchestration](adr/003-temporal-for-orchestration.md) | Durable workflows, human tasks, retries; alternatives (Step Functions, Zeebe) |
| [ADR-004 — Commerce adapter pattern](adr/004-commerce-adapter-pattern.md) | WooCommerce-first, provider-agnostic pipeline |
| [ADR-005 — LLM gateway abstraction](adr/005-llm-gateway-abstraction.md) | Provider fallback, structured outputs, evals as CI gate |
| [ADR-006 — Outbox & idempotency](adr/006-outbox-and-idempotency.md) | Reliability contract for publish/sync paths |
| `docs/evals.md` | LLM evaluation harness (golden dataset, metrics, gates) |
| `docs/runbook.md` | Operational runbooks (DLQ, stuck workflows, DR) |
| `infra/terraform/README.md` | AWS topology & provisioning guide |
| `infra/k8s/helm/omran/README.md` | Helm chart usage & values reference |

---

*This document is the living contract for the platform. Diagrams are generated from `scripts/generate-diagrams.mjs` — after any change, run `npm run diagrams` and commit the artifacts together.*
