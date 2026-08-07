-- Omran AI Agent — bootstrap migration (dev + fresh environments)
-- Applies to the shared dev Postgres; production applies per-service schemas.
-- NOTE: production splits this per service database (see docs §7); this file is
-- the single source for local/e2e runs (docker-entrypoint-initdb.d).

CREATE EXTENSION IF NOT EXISTS vector;

-- ── facebook-ingestor schema ─────────────────────────────────────────────────
CREATE SCHEMA IF NOT EXISTS ingest;
SET search_path TO ingest, public;

CREATE TABLE facebook_pages (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    page_id          text NOT NULL UNIQUE,
    name             text NOT NULL,
    access_token_ref text NOT NULL,          -- Secrets Manager ARN (never the token itself)
    enabled          boolean NOT NULL DEFAULT true,
    poller_config    jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE facebook_posts (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    fb_post_id  text NOT NULL,
    page_id     text NOT NULL REFERENCES facebook_pages (page_id) ON DELETE CASCADE,
    raw_uri     text,                        -- S3 key of archived raw payload
    text_content text,
    media_count integer NOT NULL DEFAULT 0,
    posted_at   timestamptz,
    status      text NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending','extracted','enriched','published','skipped','deleted')),
    created_at  timestamptz NOT NULL DEFAULT now(),
    UNIQUE (page_id, fb_post_id)
);
CREATE INDEX idx_fb_posts_status ON facebook_posts (status, created_at DESC);

-- ── ai-extractor schema ──────────────────────────────────────────────────────
CREATE SCHEMA IF NOT EXISTS extract;
SET search_path TO extract, public;

CREATE TABLE extractions (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    post_id        uuid NOT NULL REFERENCES ingest.facebook_posts (id) ON DELETE CASCADE,
    payload        jsonb NOT NULL,           -- validated draft (product.extracted.v1)
    confidence     double precision NOT NULL,
    model          text NOT NULL,
    prompt_version text NOT NULL,
    provider       text NOT NULL,
    created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_extractions_post ON extractions (post_id, created_at DESC);

CREATE TABLE ai_usage (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    post_id     uuid,
    provider    text NOT NULL,
    model       text NOT NULL,
    tokens_in   integer NOT NULL DEFAULT 0,
    tokens_out  integer NOT NULL DEFAULT 0,
    cost_usd    numeric(12,6) NOT NULL DEFAULT 0,
    latency_ms  integer NOT NULL DEFAULT 0,
    created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_ai_usage_created ON ai_usage (created_at);

-- ── enricher schema ──────────────────────────────────────────────────────────
CREATE SCHEMA IF NOT EXISTS enrich;
SET search_path TO enrich, public;

CREATE TABLE products (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    post_id     uuid REFERENCES ingest.facebook_posts (id) ON DELETE SET NULL,
    title       text NOT NULL,
    description text NOT NULL DEFAULT '',
    sku         text UNIQUE,
    price       numeric(12,2) NOT NULL CHECK (price > 0),
    currency    text NOT NULL DEFAULT 'EGP',
    status      text NOT NULL DEFAULT 'draft'
                CHECK (status IN ('draft','awaiting_approval','approved','published','rejected','duplicate','disabled')),
    attributes  jsonb NOT NULL DEFAULT '{}'::jsonb,
    embedding   vector(1536),                -- pgvector semantic dedup
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_products_status ON products (status, created_at DESC);
CREATE INDEX idx_products_embedding ON products USING hnsw (embedding vector_cosine_ops);

CREATE TABLE product_versions (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id uuid NOT NULL REFERENCES products (id) ON DELETE CASCADE,
    diff       jsonb NOT NULL,
    editor     text NOT NULL DEFAULT 'ai',   -- 'ai' | user email
    created_at timestamptz NOT NULL DEFAULT now()
);

-- ── workflow-orchestrator schema ─────────────────────────────────────────────
CREATE SCHEMA IF NOT EXISTS workflow;
SET search_path TO workflow, public;

CREATE TABLE approval_tasks (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id    uuid NOT NULL REFERENCES enrich.products (id) ON DELETE CASCADE,
    workflow_id   text NOT NULL,
    assignee_id   uuid,
    state         text NOT NULL DEFAULT 'awaiting'
                  CHECK (state IN ('awaiting','approved','rejected','edited','timeout')),
    ai_confidence double precision NOT NULL,
    due_at        timestamptz NOT NULL,
    decided_at    timestamptz,
    created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_approval_state ON approval_tasks (state, created_at);

-- ── catalog-publisher schema ─────────────────────────────────────────────────
CREATE SCHEMA IF NOT EXISTS catalog;
SET search_path TO catalog, public;

CREATE TABLE stores (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code        text NOT NULL UNIQUE,
    kind        text NOT NULL DEFAULT 'woocommerce',
    config_ref  text NOT NULL                -- Secrets Manager ARN
);

CREATE TABLE store_mappings (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id       uuid NOT NULL REFERENCES enrich.products (id) ON DELETE CASCADE,
    store_id         uuid NOT NULL REFERENCES stores (id),
    store_product_id text NOT NULL UNIQUE,
    store_status     text NOT NULL DEFAULT 'publish',
    last_synced_at   timestamptz NOT NULL DEFAULT now(),
    UNIQUE (product_id, store_id)
);

CREATE TABLE publish_jobs (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id       uuid NOT NULL REFERENCES enrich.products (id) ON DELETE CASCADE,
    post_id          uuid,
    state            text NOT NULL DEFAULT 'pending'
                     CHECK (state IN ('pending','running','succeeded','failed','needs_manual')),
    request          jsonb NOT NULL,
    response         jsonb,
    idempotency_key  text NOT NULL UNIQUE,
    attempt          integer NOT NULL DEFAULT 0,
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE outbox (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    topic         text NOT NULL,
    event_id      text NOT NULL UNIQUE,
    payload       jsonb NOT NULL,
    published_at  timestamptz,
    created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_outbox_unpublished ON outbox (created_at) WHERE published_at IS NULL;

-- ── sync-service schema ──────────────────────────────────────────────────────
CREATE SCHEMA IF NOT EXISTS sync;
SET search_path TO sync, public;

CREATE TABLE sync_jobs (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id        uuid,
    store_mapping_id  uuid,
    direction         text NOT NULL CHECK (direction IN ('fb_to_store','store_to_fb')),
    state             text NOT NULL CHECK (state IN ('running','succeeded','failed','drift')),
    diff              jsonb,
    ran_at            timestamptz NOT NULL DEFAULT now()
);

-- ── auth / audit / analytics ─────────────────────────────────────────────────
CREATE SCHEMA IF NOT EXISTS platform;
SET search_path TO platform, public;

CREATE TABLE users (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email        text NOT NULL UNIQUE,
    role         text NOT NULL DEFAULT 'viewer'
                 CHECK (role IN ('admin','approver','viewer','developer')),
    keycloak_sub text UNIQUE,
    created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE audit_events (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    actor_id   uuid REFERENCES users (id),
    product_id uuid,
    action     text NOT NULL,
    payload    jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE analytics_rollups (
    day        date NOT NULL,
    page_id    text NOT NULL,
    metric     text NOT NULL,
    value      numeric NOT NULL DEFAULT 0,
    PRIMARY KEY (day, page_id, metric)
);
