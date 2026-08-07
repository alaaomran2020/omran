# @omran/config

Typed, validated environment configuration shared by all services.

- TS: `createConfig(schema)` — zod-validated env access with a single failure at boot (fail fast).
- Python: mirrors the same keys via `pydantic-settings` in each service (`app/config.py`).

Rules: no `process.env` access outside this package; config is immutable after boot;
feature flags (`FF_*`) are read here so they can be kill-switched from one place.

```ts
import { createConfig, z } from '@omran/config';

export const config = createConfig({
  kafkaBrokers: z.string().default('redpanda:9092'),
  autoApproveThreshold: z.coerce.number().min(0).max(1).default(0.95),
  // ...
});
```
