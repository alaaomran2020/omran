# @omran/ai-prompts

Versioned **prompt artifacts** + the **LLM evaluation harness**.

## Layout
```
prompts/
  extract-product/v1.md        # extraction prompt (text + image instructions)
  classify-category/v1.md      # taxonomy classification prompt
  dedup-verdict/v1.md          # pairwise duplicate verdict prompt
  price-fallback/v1.md         # deterministic fallback rules (regex AR/EN)
golden/
  fixtures/*.json              # ~300 anonymized FB posts -> expected products
  expectations.yaml            # field-level accuracy expectations
src/evals.mjs                  # harness runner
```

## Rules
1. Prompts are never string literals in service code — services load them by
   `(name, version)` from this package, and record `prompt_version` in events.
2. A prompt change **must** pass evals before merge (CI gate on this path).
3. Every eval run produces `results/` artifacts (metrics JSON + failure diffs)
   committed for review.

## Metrics & gates (see docs/evals.md)
| Metric | Gate |
|---|---|
| field accuracy (title/desc/price/category) | ≥ 95% |
| price accuracy | ≥ 99% |
| category accuracy | ≥ 92% |
| hallucination rate | ≤ 0.5% |
| AR/EN mixed-price recall | ≥ 98% |

## Run
```bash
pnpm evals                 # full suite (uses OPENAI_API_KEY)
pnpm evals -- --subset ar  # AR subset only
```
