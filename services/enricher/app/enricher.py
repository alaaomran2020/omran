"""Enrichment pipeline: normalize -> classify -> images -> dedup -> validate."""
from __future__ import annotations

import logging

from app import normalize

logger = logging.getLogger(__name__)


async def handle_extracted_product(event: dict) -> None:
    """Entry point for product.extracted.v1 events.

    Steps:
      1. normalize (price AR/EN, units, HTML sanitize)
      2. classify category vs store taxonomy (LLM + rules)
      3. process images -> S3 media bucket (webp, thumbnails)
      4. embed + pgvector dedup; apply DEDUP_POLICY
      5. validate business rules -> product.enriched.v1
    """
    normalized = normalize.price_and_text(event)
    logger.info(
        "enriched product=%s price=%s %s",
        event.get("productId"),
        normalized.get("price"),
        normalized.get("currency"),
    )
    raise NotImplementedError("enrichment pipeline (see docs/architecture.md §5, §8)")
