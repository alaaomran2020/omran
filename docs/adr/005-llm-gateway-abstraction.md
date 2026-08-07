# ADR-005 — LLM gateway abstraction

**Status:** Accepted · **Date:** 2026-08-06

## Context
Extraction quality, cost, and availability depend on the LLM provider. We must be able to swap models/providers, fall back on rate limits, and gate prompt changes with evals — without rewriting the pipeline.

## Decision
- **Provider router** inside ai-extractor (and classification in enricher): ordered fallback chain (`LLM_FALLBACK_CHAIN`), circuit breaker, per-product token/cost budget.
- **Structured outputs** enforced (JSON Schema via provider-native modes), validated by Pydantic; one corrective retry then deterministic parser fallback.
- **Prompts are versioned artifacts** (`packages/ai-prompts`), never string literals; every event records `model` + `prompt_version` + `provider`.
- **Evals as a CI gate** on prompt/model changes (golden dataset — `docs/evals.md`).
- Cost metering via `ai.usage.v1` events; dashboard + alerting (see §8, §10).

## Consequences
+ No provider lock-in; fallback keeps the pipeline alive during provider incidents.
+ Quality regressions are caught by evals, not in production.
− Extra latency path (router) and eval maintenance cost — accepted.

## Alternatives considered
- Single provider hard-coded — rejected: availability/cost risk.
- Heavy frameworks (LangChain/LlamaIndex) — rejected: unnecessary abstraction layer; provider SDKs + router suffice for our two call patterns.
