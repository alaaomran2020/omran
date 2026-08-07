# enricher

**Role:** Consumes `product.extracted.v1`; normalizes price/units (AR/EN), sanitizes HTML, classifies category against the store taxonomy, processes images, runs **semantic dedup** (pgvector), validates business rules, and emits `product.enriched.v1` (status `awaiting_approval` or `duplicate`).

**Language/stack:** Python 3.12 · FastAPI · Pydantic v2 · SQLAlchemy/asyncpg · pgvector · Pillow/sharp

## Responsibilities
- Price normalization: parse AR/EN numerals, currency symbols (`ج.م`, `EGP`, `$`), optional currency conversion flag.
- Category mapping: LLM classification (prompt-versioned) against cached store taxonomy + deterministic keyword rules fallback.
- Image pipeline: decode → validate → resize/compress → strip EXIF → store `media/{pageId}/{postId}/{n}.webp`; optional background removal.
- Semantic dedup: canonical text → embedding → pgvector `cosine_distance`; top-3 candidates → LLM pairwise verdict → policy `DEDUP_POLICY` (skip | update_price | create_with_link).
- Validation: required fields, `price > 0`, images ≥ `MIN_PRODUCT_IMAGES`, length limits.

## Events
| Topic | Direction |
|---|---|
| `product.extracted.v1` | in |
| `product.enriched.v1` | out |
| `product.deduplicated.v1` | out |

## Local
```bash
uvicorn app.main:app --reload
pytest
```
