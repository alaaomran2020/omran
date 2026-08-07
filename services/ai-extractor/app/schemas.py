"""Pydantic schemas — mirror packages/contracts/events/product.extracted.v1.schema.json."""
from __future__ import annotations

from pydantic import BaseModel, Field

from typing import Literal


class FieldConfidence(BaseModel):
    value: str | float | int | None = None
    confidence: float = Field(ge=0.0, le=1.0)
    source: Literal["caption", "image", "inferred"] = "caption"


class ExtractedProduct(BaseModel):
    productId: str
    postId: str
    title: FieldConfidence
    description: FieldConfidence
    price: FieldConfidence
    currency: FieldConfidence
    condition: FieldConfidence | None = None
    stock: FieldConfidence | None = None
    variations: list[dict] = Field(default_factory=list)
    tags: list[str] = Field(default_factory=list)
    category_suggestion: str | None = None
    confidence_overall: float = Field(ge=0.0, le=1.0)
    model: str
    prompt_version: str
    provider: str
