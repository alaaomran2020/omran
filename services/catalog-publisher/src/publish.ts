/**
 * Idempotent publish path.
 *
 * Contract with the commerce adapter (packages/commerce-core):
 *   publish({ product, idempotencyKey }) -> { storeProductId, status, diff }
 *
 * The adapter is responsible for fetch-compare-update semantics keyed by
 * `idempotencyKey` persisted in store meta_data, so a retried publish never
 * creates a duplicate.
 */
import { getAdapter } from '@omran/commerce-core';
import { createHash } from 'node:crypto';

export async function publishProduct(event: {
  productId: string;
  pageId: string;
  productVersion: number;
  product?: Record<string, unknown>;
}) {
  const storeCode = process.env.STORE_CODE ?? 'omrantoys';
  const adapter = getAdapter(storeCode);
  const idempotencyKey = createHash('sha256')
    .update(`${event.productId}:${event.productVersion}`)
    .digest('hex');

  // TODO(phase 1): load full product + media refs from Postgres, then:
  return adapter.publish(
    { id: event.productId, version: event.productVersion, payload: event.product ?? {} },
    idempotencyKey,
  );
}
