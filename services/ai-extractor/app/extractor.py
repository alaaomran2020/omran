"""Extraction pipeline: media download -> LLM structured extraction."""
from __future__ import annotations

import logging

from app.schemas import ExtractedProduct

logger = logging.getLogger(__name__)


async def handle_ingested_post(event: dict) -> ExtractedProduct | None:
    """Entry point for post.ingested.v1 events.

    Steps (each idempotent by (postId, promptVersion)):
      1. resolve attachments from `event.rawUri`
      2. download media (allowlisted hosts/sizes) -> S3 raw bucket
      3. build extraction prompt (packages/ai-prompts, pinned version)
      4. call provider router -> structured JSON
      5. validate with pydantic; corrective retry on schema violation
      6. emit product.extracted.v1 + ai.usage.v1
    """
    logger.info("extracting post=%s page=%s", event.get("postId"), event.get("pageId"))
    # NOTE: full implementation wired in phase 1 — this is the contract.
    raise NotImplementedError("extraction pipeline (see docs/architecture.md §8)")
