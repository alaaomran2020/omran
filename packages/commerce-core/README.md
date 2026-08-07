# @omran/commerce-core

**Commerce adapter pattern** — the pipeline never talks to a store platform directly.

```ts
interface CommerceAdapter {
  publish(product: ProductPayload, idempotencyKey: string): Promise<{ storeProductId: string; action: 'created' | 'updated' | 'unchanged' }>;
  update(productId: string, patch: StoreProductPatch, idempotencyKey: string): Promise<{ action: 'updated' }>;
  disable(storeProductId: string): Promise<void>;
  get(storeProductId: string): Promise<StoreProduct>;
  list(updatedSince: Date): AsyncIterable<StoreProduct>;
  uploadMedia(file: Buffer, name: string, mime: string): Promise<string>;
  getCategories(): Promise<Category[]>;
}
```

Implementations: `woocommerce/` (phase 1 — OmranToys.store), `shopify/`, `magento/` (phase 4).

## WooCommerce notes
- Auth: Consumer Key/Secret (WooCommerce REST API `wc/v3`).
- Idempotency: persist `_omran_idempotency_key` in product `meta_data`; publish = fetch-by-key → diff → create/update.
- Media: `POST /wp-json/wp/v2/media` then attach `images` to product.
- Rate limits: per-store token bucket (Redis), honoring `X-RateLimit-*` headers.

## Contract tests
`pnpm test` runs adapter contract tests against WireMock (`infra/mock/omran-store`) — each adapter must pass the same suite before it can be enabled.
