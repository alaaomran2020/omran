# WireMock — Facebook Graph API stub (dev)

Simulates the Graph API so the pipeline runs end-to-end without Facebook credentials.

| Stub | Behavior |
|---|---|
| `GET /v20.0/me` | returns the configured page identity |
| `GET /v20.0/omran_page_1/posts` | returns seeded posts (2 text posts, 1 album, 1 deleted) with cursor pagination |
| `GET /v20.0/{post-id}` | single post detail |
| `GET /v20.0/{post-id}/attachments` | media attachments (image urls served from this stub) |
| `POST /webhook` | webhook sink that records received events (assertable via `/__admin/requests`) |
| `GET /v20.0/{page-id}/feed` | used by the poller |

Images: `__files/images/*.jpg` (tiny placeholder JPEGs — swap with real fixtures as needed).

## Notes
- Stub responses are **templated** (`--global-response-templating`) so `{{request.pathSegments.[1]}}` style substitution works.
- The dashboard "Replay" feature uses `/__admin/requests` to assert on webhook delivery during e2e tests.
