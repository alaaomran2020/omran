# WireMock — OmranToys.store (WooCommerce REST) stub (dev)

Simulates the store API for local development and adapter contract tests.

| Stub | Behavior |
|---|---|
| `POST /wc/v3/products` | creates product, echoes name/price, returns id 9001 + permalink |
| `PUT /wc/v3/products/{id}` | updates product |
| `GET /wc/v3/products?search=` | idempotency lookup (empty by default) |
| `POST /wp/v2/media` | media upload |
| `GET /wc/v3/products/categories` | store taxonomy (Toys tree) |

## Contract tests
`packages/commerce-core` adapter tests run against this stub and assert:
- publish returns `created` once; re-publish with same idempotency key returns `unchanged`/`updated` (no duplicate create)
- media upload is called once per image
- category mapping resolves `Educational Toys` under `Toys`

Admin UI: `http://localhost:8092/__admin` (recorded requests for assertions).
