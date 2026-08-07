# ai-extractor

**Role:** Consumes `post.ingested.v1`, downloads media (SSRF-safe) to S3, runs LLM text+vision extraction with **structured outputs**, returns a validated product draft with per-field confidence, and emits `product.extracted.v1` + `ai.usage.v1`.

**Language/stack:** Python 3.12 · FastAPI · Pydantic v2 · Kafka (aiokafka) · OpenTelemetry

## Responsibilities
- Download post media → `s3://omran-media/raw/{pageId}/{postId}/attachments/*` (size/type allowlist, pinned hosts).
- Run extraction prompt (versioned, `packages/ai-prompts`) against primary LLM provider with structured JSON output; fallback chain (`LLM_FALLBACK_CHAIN`) with circuit breaker.
- Validate against the `product.extracted.v1` schema; one corrective retry, then deterministic parser fallback (regex name/price).
- Record provider/model/tokens/cost per run → `ai.usage.v1`; enforce `LLM_MAX_TOKENS_PER_PRODUCT` kill switch.

## Events
| Topic | Direction | Payload |
|---|---|---|
| `post.ingested.v1` | in | `{postId, pageId, rawUri, mediaCount, postedAt}` |
| `product.extracted.v1` | out | `{productId, postId, draft, confidence, model, promptVersion}` |
| `ai.usage.v1` | out | `{provider, model, tokensIn, tokensOut, costUsd, latencyMs}` |

## Configuration
See `.env.example` → `LLM_*`, `S3_*`, `KAFKA_*`.

## Local
```bash
uvicorn app.main:app --reload     # consumer runs as a background task
pytest                            # unit + golden-fixture extraction tests
```

## Contract
- Extract → validate → emit. Never emit an unvalidated draft.
- `extractions` rows are append-only (every run versioned) — owned by this service.
