#!/usr/bin/env node
/**
 * Generates all architecture diagrams (SVG + PNG) for the Omran AI Agent docs.
 *
 * Renders Mermaid in pure Node (jsdom + sharp) — no browser required.
 *
 *   node scripts/generate-diagrams.mjs
 *   npm run diagrams
 *
 * Output: docs/diagrams/*.svg, docs/diagrams/*.png, docs/architecture-diagrams.html
 */
import { JSDOM } from 'jsdom';
import sharp from 'sharp';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'docs', 'diagrams');

/* ------------------------------------------------------------------ */
/* Diagram sources — single source of truth (also inlined into the     */
/* interactive HTML viewer, so diagrams can be edited & regenerated    */
/* from one place).                                                    */
/* ------------------------------------------------------------------ */
const DIAGRAMS = {
  '01-system-context': `flowchart LR
    M(["Merchant / Admin Team"])
    FB(["Facebook Pages &amp; Groups"])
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
    FB -->|"Graph API webhooks &amp; polling"| CORE
    CORE -->|"publish / update / disable products"| ST
    CORE -->|"structured extraction &amp; embeddings"| AI
    CORE -->|"alerts on failures &amp; approvals"| NOTIF
    CORE -.->|"telemetry"| OBS
    DASH -.->|"queries pipeline state"| CORE`,

  '02-container': `flowchart TB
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
    ENR --> SEARCH`,

  '03-pipeline-sequence': `sequenceDiagram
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
    Mer->>AP: review dashboard / analytics`,

  '04-deployment': `flowchart TB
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

    DEV -->|"CI/CD: test, build, scan, push GHCR"| PROD`,

  '05-data-model': `erDiagram
    FACEBOOK_PAGES ||--o{ FACEBOOK_POSTS : "publishes"
    FACEBOOK_POSTS ||--o| PRODUCTS : "maps to"
    FACEBOOK_POSTS ||--o{ EXTRACTIONS : "yields"
    PRODUCTS ||--o{ PRODUCT_VERSIONS : "has"
    PRODUCTS ||--o| STORE_MAPPINGS : "published as"
    STORES ||--o{ STORE_MAPPINGS : "targeted by"
    PRODUCTS ||--o{ APPROVAL_TASKS : "requires"
    USERS ||--o{ APPROVAL_TASKS : "reviews"
    PRODUCTS ||--o{ PUBLISH_JOBS : "drives"
    PRODUCTS ||--o{ SYNC_JOBS : "reconciled by"
    USERS ||--o{ AUDIT_EVENTS : "generates"
    PRODUCTS ||--o{ AUDIT_EVENTS : "generates"
    PRODUCTS ||--o{ AI_USAGE : "costs"

    FACEBOOK_PAGES {
        uuid id PK
        string page_id UK
        string name
        string access_token_ref
        boolean enabled
    }
    FACEBOOK_POSTS {
        uuid id PK
        string fb_post_id UK
        uuid page_id FK
        jsonb raw_meta
        text text_content
        int media_count
        timestamp posted_at
        string status
    }
    EXTRACTIONS {
        uuid id PK
        uuid post_id FK
        jsonb payload
        float confidence
        string model
        string prompt_version
        timestamp created_at
    }
    PRODUCTS {
        uuid id PK
        uuid post_id FK
        string title
        text description
        string sku UK
        decimal price
        string currency
        string status
        jsonb attributes
        timestamp created_at
    }
    PRODUCT_VERSIONS {
        uuid id PK
        uuid product_id FK
        jsonb diff
        string editor
        timestamp created_at
    }
    STORES {
        uuid id PK
        string code UK
        string kind
        jsonb config_ref
    }
    STORE_MAPPINGS {
        uuid id PK
        uuid product_id FK
        uuid store_id FK
        string store_product_id UK
        string store_status
        timestamp last_synced_at
    }
    APPROVAL_TASKS {
        uuid id PK
        uuid product_id FK
        uuid assignee_id FK
        string state
        float ai_confidence
        timestamp due_at
    }
    PUBLISH_JOBS {
        uuid id PK
        uuid product_id FK
        uuid post_id FK
        string state
        jsonb request
        jsonb response
        string idempotency_key UK
    }
    SYNC_JOBS {
        uuid id PK
        uuid product_id FK
        uuid store_mapping_id FK
        string direction
        string state
        jsonb diff
        timestamp ran_at
    }
    USERS {
        uuid id PK
        string email UK
        string role
        string keycloak_sub UK
    }
    AUDIT_EVENTS {
        bigint id PK
        uuid actor_id FK
        uuid product_id FK
        string action
        jsonb payload
        timestamp created_at
    }
    AI_USAGE {
        uuid id PK
        uuid product_id FK
        string provider
        string model
        int tokens_in
        int tokens_out
        decimal cost_usd
        timestamp created_at
    }`,
};

/* ------------------------------------------------------------------ */
/* jsdom environment + SVG text-metric polyfills                       */
/* ------------------------------------------------------------------ */
const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', {
  pretendToBeVisual: true,
  url: 'http://localhost',
});
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.DOMParser = dom.window.DOMParser;
globalThis.Element = dom.window.Element;
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.SVGElement = dom.window.SVGElement;
globalThis.Node = dom.window.Node;
globalThis.getComputedStyle = dom.window.getComputedStyle;
globalThis.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
globalThis.CSSStyleSheet = dom.window.CSSStyleSheet;

// jsdom has no SVG layout engine — estimate text metrics for mermaid.
const SKIP_TAGS = new Set(['style', 'script', 'defs', 'marker', 'clipPath', 'title', 'desc', 'metadata']);

const isSkipped = (n) => n.nodeType === 1 && SKIP_TAGS.has(n.tagName.toLowerCase());

dom.window.SVGElement.prototype.getBBox = function () {
  const tag = (this.tagName || '').toLowerCase();
  if (tag === 'text' || tag === 'tspan') {
    const fs = parseFloat(this.getAttribute('font-size') || (this.style && this.style.fontSize) || '14') || 14;
    const len = (this.textContent || '').length;
    return { x: 0, y: 0, width: len * fs * 0.62, height: fs * 1.2 };
  }
  // For containers (<g>, <rect>, <foreignObject>, …) aggregate descendant
  // text metrics. Mermaid asks the label group for its bbox, so this is
  // what actually drives dagre node sizing.
  let maxW = 0;
  let lines = 0;
  let fsSum = 0;
  let fsCount = 0;
  const visit = (n) => {
    if (isSkipped(n)) return;
    if (n.nodeType === 3) {
      const parent = n.parentElement;
      const fs = parseFloat(
        parent && (parent.getAttribute('font-size') || (parent.style && parent.style.fontSize)) || '14',
      ) || 14;
      fsSum += fs;
      fsCount += 1;
      maxW = Math.max(maxW, (n.textContent || '').length * fs * 0.62);
      lines += (n.textContent || '').split('\n').length;
    } else if (n.nodeType === 1 && n.tagName === 'tspan') {
      lines += 1;
    }
    for (const child of n.childNodes) visit(child);
  };
  visit(this);
  const attrW = parseFloat(this.getAttribute('width')) || 0;
  const attrH = parseFloat(this.getAttribute('height')) || 0;
  const avgFs = fsCount ? fsSum / fsCount : 14;
  return {
    x: 0,
    y: 0,
    width: Math.max(attrW, maxW + (tag === 'rect' ? 0 : 16)),
    height: Math.max(attrH, Math.max(lines, 1) * avgFs * 1.25 + (tag === 'rect' ? 0 : 8)),
  };
};

if (dom.window.SVGTextContentElement) {
  dom.window.SVGTextContentElement.prototype.getComputedTextLength = function () {
    let total = 0;
    const walk = (node) => {
      if (node.nodeType === 3) {
        const parent = node.parentElement;
        const fs = parseFloat(
          parent && (parent.getAttribute('font-size') || (parent.style && parent.style.fontSize)) || '14',
        ) || 14;
        total += (node.textContent || '').length * fs * 0.62;
      }
      for (const child of node.childNodes) walk(child);
    };
    walk(this);
    return total || 1;
  };
} else {
  // jsdom does not implement SVGTextContentElement — text/tspan are plain
  // SVGElement. Provide the same estimate on SVGElement.prototype.
  // IMPORTANT: count each text node ONCE — mermaid compares this against the
  // node width measured by getBBox, so both must use identical estimates.
  dom.window.SVGElement.prototype.getComputedTextLength = function () {
    const tag = (this.tagName || '').toLowerCase();
    if (tag !== 'text' && tag !== 'tspan') return 1;
    let total = 0;
    const walk = (node) => {
      if (node.nodeType === 3) {
        const parent = node.parentElement;
        const fs = parseFloat(
          parent && (parent.getAttribute('font-size') || (parent.style && parent.style.fontSize)) || '14',
        ) || 14;
        total += (node.textContent || '').length * fs * 0.62;
      }
      for (const child of node.childNodes) walk(child);
    };
    walk(this);
    return total || 1;
  };
}

const mermaid = (await import('mermaid/dist/mermaid.esm.mjs')).default;
mermaid.initialize({
  startOnLoad: false,
  securityLevel: 'loose',
  theme: 'default',
  htmlLabels: false,
  flowchart: { useMaxWidth: false, htmlLabels: false, curve: 'basis' },
  sequence: { useMaxWidth: false, mirrorActors: false },
  er: { useMaxWidth: false },
  themeVariables: {
    fontFamily: 'Inter, -apple-system, "Segoe UI", Roboto, sans-serif',
    fontSize: '14px',
  },
});

/* ------------------------------------------------------------------ */
/* True-bbox computation: jsdom has no layout engine, so the root      */
/* width/height/viewBox mermaid computes is wrong. Re-derive it from   */
/* the rendered geometry (rects, texts, path coordinates, transforms). */
/* ------------------------------------------------------------------ */
function computeTrueBBox(svgString) {
  const doc = new dom.window.DOMParser().parseFromString(svgString, 'image/svg+xml');
  const root = doc.documentElement;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const add = (x, y, w, h) => {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x + w);
    maxY = Math.max(maxY, y + h);
  };
  const walk = (el, tx, ty) => {
    const tag = (el.tagName || '').toLowerCase();
    if (SKIP_TAGS.has(tag)) return;
    const t = el.getAttribute('transform') || '';
    const m = t.match(/translate\(\s*(-?[\d.]+)[,\s]+(-?[\d.]+)/);
    const ax = tx + (m ? parseFloat(m[1]) : 0);
    const ay = ty + (m ? parseFloat(m[2]) : 0);
    if (tag === 'rect' || tag === 'foreignObject') {
      const w = parseFloat(el.getAttribute('width')) || 0;
      const h = parseFloat(el.getAttribute('height')) || 0;
      if (w > 0 && h > 0) {
        add(ax + (parseFloat(el.getAttribute('x')) || 0), ay + (parseFloat(el.getAttribute('y')) || 0), w, h);
      }
    } else if (tag === 'text') {
      const x0 = parseFloat(el.getAttribute('x')) || 0;
      const y0 = parseFloat(el.getAttribute('y')) || 0;
      const tspans = el.querySelectorAll('tspan');
      if (tspans.length) {
        for (const ts of tspans) {
          const fs = parseFloat(ts.getAttribute('font-size')) || 14;
          const w = (ts.textContent || '').length * fs * 0.62;
          const tx2 = parseFloat(ts.getAttribute('x')) || x0;
          const ty2 = parseFloat(ts.getAttribute('y')) || y0;
          add(ax + tx2, ay + ty2, w, fs * 1.25);
        }
      } else if (el.textContent) {
        add(ax + x0, ay + y0, (el.textContent || '').length * 14 * 0.62, 17);
      }
    } else if (tag === 'path') {
      const d = el.getAttribute('d') || '';
      const nums = [...d.matchAll(/-?\d*\.?\d+(?:[eE][-+]?\d+)?/g)].map((mm) => parseFloat(mm[0]));
      for (let i = 0; i + 1 < nums.length; i += 2) add(ax + nums[i], ay + nums[i + 1], 0, 0);
    }
    for (const child of el.children) walk(child, ax, ay);
  };
  walk(root, 0, 0);
  if (!Number.isFinite(minX)) return null;
  return { minX, minY, width: maxX - minX, height: maxY - minY };
}

function fixSvgDims(svgString) {
  const bbox = computeTrueBBox(svgString);
  if (!bbox) return svgString;
  const doc = new dom.window.DOMParser().parseFromString(svgString, 'image/svg+xml');
  const root = doc.documentElement;
  const pad = 8;
  root.setAttribute('width', String(Math.ceil(bbox.width + pad * 2)));
  root.setAttribute('height', String(Math.ceil(bbox.height + pad * 2)));
  root.setAttribute('viewBox', `${bbox.minX - pad} ${bbox.minY - pad} ${bbox.width + pad * 2} ${bbox.height + pad * 2}`);
  return new dom.window.XMLSerializer().serializeToString(root);
}

/* ------------------------------------------------------------------ */
/* Renderer                                                            */
/* ------------------------------------------------------------------ */
async function renderOne(name, source) {
  const { svg: rawSvg } = await mermaid.render(`diagram-${name}`, source);
  const svg = fixSvgDims(rawSvg);
  const svgPath = join(OUT, `${name}.svg`);
  const pngPath = join(OUT, `${name}.png`);
  await writeFile(svgPath, svg);
  let meta;
  try {
    meta = await sharp(Buffer.from(svg)).metadata();
    await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(pngPath);
  } catch (err) {
    console.warn(`  ⚠ ${name}: PNG skipped (${err.message}) — SVG still written`);
  }
  console.log(
    `  ✓ ${name}  (svg ${(Buffer.byteLength(svg) / 1024).toFixed(1)} KB, canvas ${meta ? meta.width + 'x' + meta.height : '?'})`,
  );
}

await mkdir(OUT, { recursive: true });
console.log(`Rendering ${Object.keys(DIAGRAMS).length} diagrams → ${OUT}`);
let failures = 0;
for (const [name, source] of Object.entries(DIAGRAMS)) {
  try {
    await renderOne(name, source);
  } catch (err) {
    failures += 1;
    console.error(`  ✗ ${name}: ${err.message}`);
  }
}
if (failures) {
  console.error(`${failures} diagram(s) failed`);
  process.exit(1);
}

/* ------------------------------------------------------------------ */
/* Standalone HTML viewer (Mermaid rendered client-side via CDN)       */
/* ------------------------------------------------------------------ */
const diagramBlocks = Object.entries(DIAGRAMS)
  .map(([name, source]) => `  <div class="card">
    <h2 id="${name}"><a href="#${name}">${name.replace(/^\d+-/, '')}</a></h2>
    <pre class="mermaid">\n${source}\n    </pre>
  </div>`)
  .join('\n');

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>Omran AI Agent — Architecture Diagrams</title>
<script type="module">
  import mermaid from 'https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs';
  mermaid.initialize({
    startOnLoad: true,
    theme: 'default',
    flowchart: { useMaxWidth: true, htmlLabels: true },
    sequence: { useMaxWidth: true },
    er: { useMaxWidth: true },
    themeVariables: { fontFamily: 'Inter, -apple-system, "Segoe UI", Roboto, sans-serif' },
  });
</script>
<style>
  :root { color-scheme: light; }
  body { font-family: Inter, -apple-system, "Segoe UI", Roboto, sans-serif; margin: 0; background: #f6f8fa; color: #1f2328; }
  header { background: #0d1117; color: #fff; padding: 28px 32px; }
  header h1 { margin: 0 0 6px; font-size: 22px; }
  header p { margin: 0; color: #9da7b3; font-size: 14px; }
  main { max-width: 1200px; margin: 0 auto; padding: 24px 16px 64px; }
  .card { background: #fff; border: 1px solid #d8dee4; border-radius: 10px; padding: 20px 20px 28px; margin: 28px 0; box-shadow: 0 1px 2px rgba(0,0,0,.04); overflow-x: auto; }
  .card h2 { font-size: 16px; margin: 0 0 16px; }
  .card h2 a { color: #0969da; text-decoration: none; }
  .card .mermaid { display: flex; justify-content: center; }
  footer { text-align: center; color: #6e7781; font-size: 13px; padding: 24px; }
  @media (prefers-color-scheme: dark) {
    body { background: #0d1117; color: #e6edf3; }
    .card { background: #161b22; border-color: #30363d; }
  }
</style>
</head>
<body>
<header>
  <h1>Omran AI Agent — Architecture Diagrams</h1>
  <p>AI-powered automation platform that turns Facebook posts into products on OmranToys.store</p>
</header>
<main>
${diagramBlocks}
</main>
<footer>Rendered live with Mermaid · PNG copies in <code>docs/diagrams/</code> · Regenerate with <code>npm run diagrams</code></footer>
</body>
</html>
`;

await writeFile(join(ROOT, 'docs', 'architecture-diagrams.html'), html);
console.log('  ✓ docs/architecture-diagrams.html (interactive viewer)');
