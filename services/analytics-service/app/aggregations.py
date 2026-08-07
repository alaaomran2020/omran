"""Event → rollup aggregation logic."""
from __future__ import annotations

import logging

logger = logging.getLogger(__name__)

_TOPICS = (
    "post.ingested.v1",
    "product.extracted.v1",
    "product.enriched.v1",
    "product.approved.v1",
    "product.rejected.v1",
    "product.published.v1",
    "product.publish_failed.v1",
    "ai.usage.v1",
)


async def handle_event(topic: str, event: dict) -> None:
    """Upsert per-day/per-page rollups (analytics_rollups).

    SQL (representative):
        INSERT INTO analytics_rollups (day, page_id, metric, value)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (day, page_id, metric) DO UPDATE SET value = value + EXCLUDED.value;
    """
    logger.debug("rollup topic=%s product=%s", topic, event.get("productId"))


async def overview(from_: str | None, to: str | None) -> dict:
    """Headline KPIs for the dashboard (read from analytics_rollups)."""
    return {
        "posts_ingested": 0,
        "products_published": 0,
        "conversion_rate": 0.0,
        "avg_confidence": 0.0,
        "ai_cost_usd_total": 0.0,
        "publish_latency_p95_ms": 0.0,
        "note": "Implementation wiring in phase 1 — see docs/architecture.md §5, §10",
    }
