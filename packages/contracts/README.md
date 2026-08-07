# @omran/contracts

Single source of truth for the **event contracts** and **Kafka topic registry** of the platform.

- `events/*.schema.json` — JSON Schema (draft-07) per event; validated on produce **and** consume.
- `topics.yaml` — topic registry: partition key, ordering semantics, retention, cleanup policy.
- Generated TS types (`pnpm build` → `dist/*.d.ts`) used by all TS services.

## Rules
1. Events are **versioned**: breaking change → new file `*.v2.schema.json` + dual-write (see `docs/architecture.md §15.6`).
2. Producers must validate before publishing; consumers must validate before processing (poisoned → `.dead` topic).
3. `eventId` (UUIDv7) and `occurredAt` are required on every envelope.
4. `x-` prefixed fields are allowed and must be ignored by consumers (forward compat).
