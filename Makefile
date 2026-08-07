# ─────────────────────────────────────────────────────────────────────────────
# Omran AI Agent — Makefile (dev & CI entrypoints)
# ─────────────────────────────────────────────────────────────────────────────
SHELL := /bin/bash
COMPOSE := docker compose -f infra/docker/compose/docker-compose.yml
COMPOSE_OBS := $(COMPOSE) -f infra/docker/compose/docker-compose.observability.yml
PROFILE := --profile app

.DEFAULT_GOAL := help

help: ## Show this help
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-18s\033[0m %s\n", $$1, $$2}'

# ── Local development ─────────────────────────────────────────────────────────

infra: ## Start infrastructure only (postgres, kafka, temporal, minio, mocks, keycloak…)
	$(COMPOSE) up -d

dev: ## Start full stack (infra + all app services with hot reload)
	$(COMPOSE) $(PROFILE) up --build -d
	@echo "Dashboard:  http://localhost:3000"
	@echo "API BFF:    http://localhost:8080/api/health"
	@echo "Kafka UI:   http://localhost:8082"
	@echo "Temporal UI:http://localhost:8088"
	@echo "Keycloak:   http://localhost:8081 (admin/admin)"
	@echo "MinIO:      http://localhost:9001 (minioadmin/minioadmin)"
	@echo "Grafana:    http://localhost:3001 (admin/admin)"
	@echo "Mock FB:    http://localhost:8091/__admin"
	@echo "Mock store: http://localhost:8092/__admin"

dev-obs: ## Start full stack + observability extras (Grafana/Loki/Tempo)
	$(COMPOSE_OBS) $(PROFILE) up --build -d

up: dev

down: ## Stop and remove the stack
	$(COMPOSE) $(PROFILE) down --remove-orphans

logs: ## Tail logs: make logs svc=<service>
	$(COMPOSE) logs -f --tail=200 $(svc)

ps: ## List running containers
	$(COMPOSE) ps

seed: ## Seed dev data (mock FB posts, demo pages, realm import)
	$(COMPOSE) exec mock-fb curl -s -X POST http://localhost:8080/__admin/mappings/import -d @/home/wiremock/mappings/posts.json >/dev/null
	@echo "Seeded mock Facebook posts"

# ── Quality ───────────────────────────────────────────────────────────────────

install: ## Install workspace deps (pnpm)
	pnpm install --frozen-lockfile

lint: ## Lint & format all packages/services
	pnpm -r lint

test: ## Unit + integration tests
	pnpm -r test

test-e2e: ## E2E via compose (mocks + all services)
	$(COMPOSE) -f infra/docker/compose/docker-compose.e2e.yml up --build --abort-on-container-exit

build: ## Build all images (multi-arch handled in CI)
	pnpm -r build

evals: ## Run LLM evaluation harness (packages/ai-prompts)
	cd packages/ai-prompts && pnpm evals

diagrams: ## Regenerate architecture diagrams (docs/diagrams + HTML viewer)
	node scripts/generate-diagrams.mjs

# ── DB ────────────────────────────────────────────────────────────────────────

migrate: ## Apply migrations to local Postgres
	docker compose exec -T postgres psql -U omran -d omran -f - < infra/db/migrations/0001_init.sql
	@echo "Migrations applied (see infra/db/migrations for the full ordered set)"

# ── Production helpers ────────────────────────────────────────────────────────

helm-template: ## Render Helm manifests for review
	helm template omran infra/k8s/helm/omran -f infra/k8s/helm/omran/values-staging.yaml | kubectl apply --dry-run=client -f - >/dev/null && echo OK

terraform-plan: ## Terraform plan (needs AWS creds)
	cd infra/terraform && terraform plan

.PHONY: help infra dev dev-obs up down logs ps seed install lint test test-e2e build evals diagrams migrate helm-template terraform-plan
