#!/usr/bin/env node
/**
 * LLM evaluation harness — golden-dataset gates for prompt/model changes.
 *
 *   node src/evals.mjs            # full run, writes results/artifacts
 *   node src/evals.mjs --ci       # CI mode: exit 1 when gates fail
 *
 * Golden fixtures live in ../golden/fixtures/*.json:
 *   { id, post: { text, imageHint? }, expected: { title, price, currency, ... } }
 */
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import OpenAI from 'openai';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const GATES = {
  fieldAccuracy: 0.95,   // title/description/price/category agreement
  priceAccuracy: 0.99,
  categoryAccuracy: 0.92,
  hallucinationRate: 0.005,
};

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

async function loadFixtures() {
  const dir = join(ROOT, 'golden', 'fixtures');
  const files = (await readdir(dir)).filter((f) => f.endsWith('.json'));
  const fixtures = [];
  for (const f of files) {
    const parsed = JSON.parse(await readFile(join(dir, f), 'utf8'));
    fixtures.push(...(Array.isArray(parsed) ? parsed : [parsed]));
  }
  return fixtures;
}

async function extract(post) {
  const prompt = await readFile(join(ROOT, 'prompts', 'extract-product', 'v1.md'), 'utf8');
  const res = await openai.chat.completions.create({
    model: process.env.LLM_EXTRACTION_MODEL ?? 'gpt-4o',
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: prompt },
      { role: 'user', content: post.text },
    ],
    temperature: 0,
  });
  return JSON.parse(res.choices[0].message.content);
}

function fieldOk(actual, expected) {
  if (expected == null) return true; // null expectation = "may be null"
  return String(actual?.value ?? actual) === String(expected);
}

async function main() {
  const ci = process.argv.includes('--ci');
  const fixtures = await loadFixtures();
  console.log(`running evals on ${fixtures.length} fixtures`);

  const rows = [];
  for (const fx of fixtures) {
    const actual = await extract(fx.post);
    rows.push({
      id: fx.id,
      expected: fx.expected,
      actual,
      ok: {
        title: fieldOk(actual.title?.value, fx.expected.title),
        price: fieldOk(actual.price?.value, fx.expected.price),
        currency: fieldOk(actual.currency?.value, fx.expected.currency),
        category: fieldOk(actual.categorySuggestion, fx.expected.category),
      },
    });
  }

  const n = rows.length;
  const score = (key) => rows.filter((r) => r.ok[key]).length / n;
  const results = {
    generatedAt: new Date().toISOString(),
    promptVersion: 'extract-product/v1',
    model: process.env.LLM_EXTRACTION_MODEL ?? 'gpt-4o',
    n,
    fieldAccuracy: score('title'),
    priceAccuracy: score('price'),
    currencyAccuracy: score('currency'),
    categoryAccuracy: score('category'),
    failures: rows.filter((r) => Object.values(r.ok).some((v) => !v)).map((r) => ({ id: r.id, actual: r.actual })),
  };
  results.hallucinationRate = results.failures.length / n;

  await mkdir(join(ROOT, 'results'), { recursive: true });
  const out = join(ROOT, 'results', `evals-${Date.now()}.json`);
  await writeFile(out, JSON.stringify(results, null, 2));

  console.table({
    fieldAccuracy: results.fieldAccuracy,
    priceAccuracy: results.priceAccuracy,
    categoryAccuracy: results.categoryAccuracy,
    hallucinationRate: results.hallucinationRate,
  });

  const failed = [
    ['fieldAccuracy', results.fieldAccuracy, GATES.fieldAccuracy],
    ['priceAccuracy', results.priceAccuracy, GATES.priceAccuracy],
    ['categoryAccuracy', results.categoryAccuracy, GATES.categoryAccuracy],
    ['hallucinationRate', results.hallucinationRate, GATES.hallucinationRate],
  ].filter(([, v, g]) => (v ?? 0) < g);

  if (failed.length) {
    console.error('EVAL GATES FAILED:', failed);
    process.exit(ci ? 1 : 2);
  }
  console.log('all eval gates passed — artifact:', out);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
