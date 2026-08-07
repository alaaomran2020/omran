# @omran/observability

Shared OpenTelemetry setup (traces + metrics) and logging conventions.

```ts
import { initObservability } from '@omran/observability';
initObservability({ serviceName: 'catalog-publisher' });
```

Python services use the same conventions via `opentelemetry-sdk` + the OTLP exporter wired in `app/main.py`.

## Conventions
- Trace parent propagation across Kafka: W3C `traceparent` is attached to message headers on produce and resumed on consume.
- Span names: `<service>.<operation>` (e.g., `catalog-publisher.publish_product`).
- Metrics emitted per service: `omran_events_consumed_total`, `omran_events_published_total`,
  `omran_publish_requests_total{store}`, `omran_llm_tokens_total{provider,model}`,
  `omran_pipeline_latency_seconds{stage}` (histogram).
- Logs: structured JSON (`pino`/`logging`), fields `{app, env, trace_id, span_id}`; never log secrets/tokens.
