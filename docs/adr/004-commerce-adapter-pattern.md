# ADR-004 — Commerce adapter pattern

**Status:** Accepted · **Date:** 2026-08-06

## Context
The store platform (OmranToys.store) may change platforms or add channels over time. Pipeline services must not know WooCommerce/Shopify API details.

## Decision
- Define a stable **`CommerceAdapter` interface** (`packages/commerce-core`) — publish/update/disable/get/list/uploadMedia/getCategories.
- **WooCommerce adapter first** (phase 1); Shopify/Magento adapters later behind the same interface.
- The adapter owns **idempotency**: `_omran_idempotency_key` persisted in store meta_data; publish = fetch-by-key → diff → create/update.
- **Contract tests** (against WireMock) gate every adapter before it can be enabled.

## Consequences
+ Store swap = new adapter + config; pipeline untouched.
+ Idempotent publishing prevents duplicate products regardless of retries.
− Adapter needs to encapsulate platform quirks (auth, rate limits) — acceptable isolation cost.

## Alternatives considered
- Direct WooCommerce SDK calls in catalog-publisher — rejected: couples pipeline to one vendor.
- Third-party integration middleware (Zapier etc.) — rejected: no transactionality/idempotency guarantees, cost per operation.
