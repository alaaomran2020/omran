# facebook-ingestor

**Role:** The only service that talks to the Facebook Graph API. Receives real-time webhooks (`/fb/webhook`, HMAC-verified), runs scheduled pollers per page (rate-limit-aware, backoff), de-duplicates posts, archives raw payloads to S3, and emits `post.ingested.v1`.

**Language/stack:** TypeScript · Node 22 · Express · kafkajs · ioredis · @aws-sdk/client-s3

## Responsibilities
- Webhook: GET verify (challenge), POST events (HMAC `sha1`/`sha256` with `FB_APP_SECRET`), fan-out per `page_id`.
- Poller: for each enabled page, fetch `/me/posts?since=` with cursor; Redis token-bucket honoring FB `x-app-usage`; exponential backoff on 4xx/5xx.
- Dedup: Redis short-window + Postgres unique `(page_id, fb_post_id)`.
- Archive: raw Graph payload → `s3://omran-raw/raw/{pageId}/{postId}/post.json`.
- Emit: `post.ingested.v1` (with `dedupHash`), also `post.updated.v1` / `post.deleted.v1` when edits/deletions detected.

## Events
| Topic | Direction |
|---|---|
| `post.ingested.v1` | out |
| `post.updated.v1`, `post.deleted.v1` | out (for sync-service) |

## Configuration
`FB_*` group in `.env.example`. Prod: page tokens from Secrets Manager, per-page poller config in `facebook_pages`.

## Local
```bash
pnpm dev            # runs webhook server + pollers
pnpm test
```
WireMock stub at `http://mock-fb:8080` simulates the Graph API (see `infra/mock/facebook-graph`).
