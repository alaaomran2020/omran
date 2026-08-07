# sync-service

**Role:** Keeps Facebook posts and OmranToys.store products **in lockstep** both ways, plus scheduled reconciliation and drift reports.

**Language/stack:** TypeScript · Node 22 · Express (store webhook receiver) · kafkajs · Postgres · ioredis

## Sync paths

| Path | Trigger | Action |
|---|---|---|
| FB edit → store | `post.updated.v1` (ingestor) | diff → update store product (price/description/images/stock) → `product.updated.v1` |
| FB delete → store | `post.deleted.v1` (ingestor) | disable store product (soft) → `product.disabled.v1` |
| Store edit → FB/platform | `store.product_changed.v1` (store webhook) | notify owner; optionally update source post (opt-in policy) |
| Reconciliation | CronJob (daily) | compare `store_mappings` vs live store catalog → drift report + `sync_jobs` audit |

## Events
| Topic | Direction |
|---|---|
| `post.updated.v1`, `post.deleted.v1` | in |
| `store.product_changed.v1` | in (via store webhook endpoint `/store/webhook/:storeCode`) |
| `product.updated.v1`, `product.disabled.v1`, `sync.report.v1` | out |

## Configuration
`STORE_*`, `FB_*` groups; per-store webhook secrets in Secrets Manager.

## Local
```bash
pnpm dev
pnpm test
```
Reconciliation one-shot: `pnpm run reconcile`.
