/**
 * ingest_post — the durable pipeline workflow.
 *
 * Deterministic workflow code (Temporal): no side effects outside activities
 * and signals. Every decision point is recorded in workflow history.
 */
import { proxyActivities, signal, condition, log, sleep } from '@temporalio/workflow';
import type * as activities from '../activities.js';

const { extractProduct, enrichProduct, publishToStore, createApprovalTask } = proxyActivities<typeof activities>({
  startToCloseTimeout: '15 minutes',
  retry: { initialInterval: '1s', backoffCoefficient: 2, maximumInterval: '5m', maximumAttempts: 5 },
});

export interface IngestPostInput {
  postId: string;
  pageId: string;
  mediaCount: number;
  postedAt: string;
  dedupHash: string;
}

export type ApprovalDecision =
  | { kind: 'approved' }
  | { kind: 'rejected'; reason: string }
  | { kind: 'edited'; patch: Record<string, unknown> };

const approval = signal<ApprovalDecision>('approval-decision');

export async function ingestPost(input: IngestPostInput): Promise<{ status: string; storeProductId?: string }> {
  log.info('workflow started', { postId: input.postId });

  // 1 — extraction
  const extraction = await extractProduct(input);

  // 2 — enrichment (normalize, classify, dedup)
  const enriched = await enrichProduct({ postId: input.postId, extractionId: extraction.extractionId });

  // 3 — approval (human-in-the-loop)
  const autoApprove = (enriched.confidence ?? 0) >= Number(process.env.AUTO_APPROVE_CONFIDENCE_THRESHOLD ?? '0.95');
  let decision: ApprovalDecision = autoApprove ? { kind: 'approved' } : { kind: 'rejected', reason: 'pending-human' };

  if (!autoApprove) {
    await createApprovalTask({ productId: enriched.productId, confidence: enriched.confidence });
    const timeoutMs = Number(process.env.APPROVAL_TIMEOUT_HOURS ?? '72') * 3_600_000;
    const decided = await condition(() => approval !== undefined, timeoutMs);
    if (decided && approval.value) {
      decision = approval.value;
    } else {
      decision = { kind: 'rejected', reason: 'approval-timeout' };
    }
  }

  if (decision.kind !== 'approved') {
    log.info('workflow finished (rejected)', { postId: input.postId, reason: decision.reason });
    return { status: decision.kind === 'edited' ? 'edited' : 'rejected' };
  }

  // 4 — publish (idempotent, retried by Temporal)
  const published = await publishToStore({
    productId: enriched.productId,
    pageId: input.pageId,
    productVersion: enriched.version,
  });

  // 5 — optional: comment on the FB post with the store link (phase 2)

  log.info('workflow completed', { postId: input.postId, storeProductId: published.storeProductId });
  return { status: 'published', storeProductId: published.storeProductId };
}
