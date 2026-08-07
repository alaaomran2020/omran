# analytics-service

**Role:** Consumes all pipeline events; aggregates KPIs (posts→products conversion, publish success rate, approval latency, **AI cost per product**, error rates) into rollup tables; exposes the reporting API used by the dashboard.

**Language/stack:** Python 3.12 · FastAPI · SQLAlchemy/asyncpg · aiokafka

## KPIs (v1)
- `posts_ingested`, `products_extracted`, `products_enriched`, `products_published` per day/page
- conversion funnel (ingested → published) + average confidence
- publish latency (approve → live), approval queue wait time
- `ai_usage`: cost & tokens per product / provider / model; daily cost alerts
- error/deduplication rates; DLQ depth

## API (behind api-gateway BFF)
| Route | Purpose |
|---|---|
| `GET /analytics/overview?from&to` | headline KPIs |
| `GET /analytics/funnel?pageId` | per-page funnel |
| `GET /analytics/ai-cost?from&to&groupBy` | LLM cost breakdown |
| `GET /analytics/publish-latency` | latency percentiles |

## Local
```bash
uvicorn app.main:app --reload
pytest
```
