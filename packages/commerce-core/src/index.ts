/** Commerce adapter registry. */
import type { CommerceAdapter } from './types.js';
import { WooCommerceAdapter } from './woocommerce/index.js';

const REGISTRY = new Map<string, CommerceAdapter>();

export function registerAdapter(code: string, adapter: CommerceAdapter): void {
  REGISTRY.set(code, adapter);
}

export function getAdapter(code: string): CommerceAdapter {
  const adapter = REGISTRY.get(code);
  if (!adapter) {
    throw new Error(`no commerce adapter registered for store '${code}'`);
  }
  return adapter;
}

export { WooCommerceAdapter } from './woocommerce/index.js';
export type { CommerceAdapter, ProductPayload, StoreProduct, StoreProductPatch, Category } from './types.js';

// Default registration — STORE_CODE env selects which one a deployment uses.
registerAdapter('omrantoys', new WooCommerceAdapter());
registerAdapter('woocommerce', new WooCommerceAdapter());
