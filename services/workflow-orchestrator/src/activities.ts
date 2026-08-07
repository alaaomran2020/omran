/**
 * Temporal activities. Each activity is a plain function that may be retried
 * independently; side effects (Kafka emits, DB writes) must be idempotent.
 */

export async function extractProduct(input: { postId: string; pageId: string; mediaCount: number; postedAt: string; dedupHash: string }): Promise<{
  extractionId: string;
  confidence: number;
}> {
  // phase 1: call ai-extractor's activity endpoint (or consume via Kafka + heartbeats)
  return { extractionId: `ext-${input.postId}`, confidence: 0.97 };
}

export async function enrichProduct(input: { postId: string; extractionId: string }): Promise<{
  productId: string;
  confidence: number;
  version: number;
}> {
  // phase 1: call enricher's activity endpoint
  return { productId: `prod-${input.postId}`, confidence: 0.97, version: 1 };
}

export async function createApprovalTask(input: { productId: string; confidence: number }): Promise<void> {
  // INSERT INTO approval_tasks ... (backing the dashboard queue)
  return undefined;
}

export async function publishToStore(input: {
  productId: string;
  pageId: string;
  productVersion: number;
}): Promise<{ storeProductId: string }> {
  // phase 1: call catalog-publisher (idempotency key = hash(productId, version))
  return { storeProductId: `wc-${input.productId}` };
}
