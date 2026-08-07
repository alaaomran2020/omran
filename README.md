# Omran AI Agent

AI-powered automation platform that watches **Facebook pages/groups** and automatically turns their posts into **products on OmranToys.store** — with LLM extraction, enrichment, human approval, and bidirectional sync.

> Full system design: **[docs/architecture.md](docs/architecture.md)** · Interactive diagrams: **[docs/architecture-diagrams.html](docs/architecture-diagrams.html)**

## Highlights

- **Event-driven microservices** (Kafka/Redpanda) orchestrated by **Temporal** durable workflows
- **Human-in-the-loop** approval queue with confidence-gated auto-publish
- **Provider-agnostic LLM gateway** (OpenAI / Anthropic / Gemini / local vLLM) with structured outputs, fallback, and eval-gated prompts
- **Semantic dedup** with pgvector; **commerce adapter pattern** (WooCommerce first, Shopify/Magento pluggable)
- **GitOps** delivery: GitHub Actions → GHCR → Argo CD on EKS; docker-compose dev stack with WireMock mocks (no external credentials needed)

## Repository layout

```
apps/web-dashboard          # Next.js merchant dashboard
services/*                  # 9 microservices (NestJS/FastAPI/Temporal workers)
packages/*                  # contracts (event schemas), commerce adapters, prompts, config
infra/                      # docker compose, helm, terraform, monitoring, mocks, keycloak
docs/                       # architecture, ADRs, evals, runbooks, diagrams
```

## Quick start (local)

```bash
cp .env.example .env        # defaults are mock-ready; fill real keys when needed
make dev                    # infra + all services + mocks + observability
make dev-ui                 # open dashboard http://localhost:3000, Kafka UI, Temporal UI, Grafana
```

Prerequisites: Docker ≥ 24, Node ≥ 22, pnpm ≥ 9 (for app dev).

## Common commands

```bash
make dev          # full stack up (docker compose --profile app)
make infra        # infra only (postgres, kafka, temporal, minio, mocks…)
make down         # teardown
make logs svc=ai-extractor
make test lint build
make diagrams     # regenerate architecture diagrams from scripts/generate-diagrams.mjs
make evals        # run LLM evaluation harness (packages/ai-prompts)
```

## Environments

| Env | How | Docs |
|---|---|---|
| local | `docker compose` + mocks | [§14 architecture](docs/architecture.md#14-docker-architecture) |
| ci | GitHub Actions, ephemeral compose | [`.github/workflows/ci.yml`](.github/workflows/ci.yml) |
| staging / prod | EKS + Helm + Argo CD, Terraform AWS | [§15 deployment plan](docs/architecture.md#15-production-deployment-plan) · [`infra/terraform`](infra/terraform) · [`infra/k8s/helm/omran`](infra/k8s/helm/omran) |

## Docs index

- [Architecture (master doc)](docs/architecture.md)
- [Architecture diagrams (interactive)](docs/architecture-diagrams.html)
- [ADRs](docs/adr/) — key decisions & rationale
- [LLM evaluation harness](docs/evals.md)
- [Operational runbooks](docs/runbook.md)
