# LLM Evaluation Harness

Golden-dataset gates for every prompt/model change — quality is a CI concern, not a production incident.

## Dataset

`packages/ai-prompts/golden/fixtures/*.json` — ~300 anonymized Facebook posts (real posts scrubbed of PII) annotated by the merchant team:

| Subset | Count | Coverage |
|---|---|---|
| `ar/` | 120 | Arabic captions, Arabic-Indic digits, `ج.م`/`جنية` prices |
| `en/` | 100 | English captions, `$`/EGP mixed |
| `images/` | 50 | price/condition only visible in image |
| `negative/` | 30 | non-product posts (must be classified as non-product) |

Fixture shape:

```json
{
  "id": "ar-007",
  "post": { "text": "حصان هزاز خشبي فاخر 🐎 السعر 850 ج.م", "imageHint": "rocking horse on white bg" },
  "expected": { "title": "حصان هزاز خشبي", "price": 850, "currency": "EGP", "category": "Outdoor Toys", "nonProduct": false }
}
```

## Metrics & gates

| Metric | Definition | Gate |
|---|---|---|
| field accuracy | expected == actual for title/description/price/currency/category | ≥ 95% |
| price accuracy | numeric equality after normalization | ≥ 99% |
| category accuracy | exact taxonomy leaf match | ≥ 92% |
| hallucination rate | fields present in output but absent in post | ≤ 0.5% |
| AR/EN recall | mixed-language posts parsed correctly | ≥ 98% |
| non-product precision | negative fixtures rejected | ≥ 99% |

## Running

```bash
cd packages/ai-prompts
pnpm evals                 # full suite -> results/evals-<ts>.json
pnpm evals -- --subset ar  # subset
pnpm evals -- --ci         # CI mode: exit 1 on gate failure
```

## CI enforcement

`.github/workflows/ci.yml` job `evals` runs when a PR touches `packages/ai-prompts/**`.
Failure blocks merge. Results artifact uploaded for review.

## Process

1. Edit prompt → bump version (`extract-product/v2.md`).
2. Run evals; iterate until gates pass.
3. Merge → services pick up the new prompt version via config (no code change).
4. Production traffic gradually moves to v2 via feature flag; monitor `product.extracted` confidence distribution; rollback = flip flag back.

## Model matrix

Evals run against the *primary* model per provider; a matrix run (`--providers openai,anthropic,gemini`) is scheduled nightly to detect provider drift.
