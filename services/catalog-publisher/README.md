# catalog-publisher

**Role:** The only service that writes to the store. Consumes `product.approved.v1`, maps the platform product to the store API via the **commerce adapter** (`packages/commerce-core`), publishes idempotently (create/update/disable), uploads media, records `store_mappings` + `publish_jobs`, and emits `product.published.v1` / `product.publish_failed.v1`.

**Language/stack:** TypeScript · Node 22 · Express · kafkajs · Postgres (outbox)

## Responsibilities
- **Idempotent publish:** `idempotency_key = sha256(productId + productVersion)` stored in store `meta_data`; fetch → compare → update instead of blind create. No duplicate products ever.
- **Transactional outbox:** `publish_jobs` + `outbox` rows commit in one Postgres transaction; outbox worker publishes `product.published` reliably (at-least-once).
- **Media upload:** store media API (WooCommerce `media`) with retry; main image ordering; alt text from product title.
- **Category/tag mapping:** store taxonomy fetched & cached (Redis), mapped from `category_suggestion` + rules.
- **Failure handling:** store 4xx (validation) → reject without retry + notify; 5xx/timeouts → Temporal retry with backoff; after `maxAttempts` → `product.publish_failed.v1` + DLQ replay path.

## Commerce adapters (`packages/commerce-core`)
| Adapter | Status |
|---|---|
| WooCommerce `wc/v3` | phase 1 (primary — OmranToys.store) |
| Shopify Storefront/Admin | phase 4 |
| Magento REST | phase 4 |

## Local
```bash
pnpm dev
pnpm test
```
WireMock stub at `http://mock-store:8080` (`infra/mock/omran-store`) records every request for assertions.
