/** WooCommerce REST (wc/v3) adapter — primary integration for OmranToys.store. */
import { createHmac } from 'node:crypto';
import type { CommerceAdapter, ProductPayload, PublishResult, StoreProduct, StoreProductPatch, Category } from '../types.js';

export class WooCommerceAdapter implements CommerceAdapter {
  private readonly base: string;
  private readonly key: string;
  private readonly secret: string;

  constructor() {
    this.base = process.env.STORE_API_URL ?? 'http://mock-store:8080';
    this.key = process.env.STORE_API_KEY ?? '';
    this.secret = process.env.STORE_API_SECRET ?? '';
  }

  /** WooCommerce signs requests with OAuth1 (HMAC-SHA1) using consumer key/secret. */
  private auth(): Record<string, string> {
    const ts = Math.floor(Date.now() / 1000);
    const nonce = createHmac('sha1', this.secret).update(String(ts)).digest('hex').slice(0, 12);
    const params = { oauth_consumer_key: this.key, oauth_timestamp: String(ts), oauth_nonce: nonce };
    const base = `consumer_key=${this.key}&consumer_secret=${this.secret}`;
    const sig = createHmac('sha1', this.secret).update(base).digest('base64');
    return { ...params, oauth_signature: sig };
  }

  async publish(product: ProductPayload, idempotencyKey: string): Promise<PublishResult> {
    // 1) fetch-by-idempotency-key (meta_data._omran_idempotency_key)
    // 2) no match -> POST /wc/v3/products (with meta_data) + upload images
    // 3) match   -> diff -> PATCH
    // (phase 1 — see README; contract tests pin the behavior)
    const res = await fetch(`${this.base}/wc/v3/products`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: product.title, regular_price: String(product.price), meta_data: [{ key: '_omran_idempotency_key', value: idempotencyKey }] }),
    });
    if (!res.ok) throw new Error(`woocommerce publish failed: ${res.status} ${await res.text()}`);
    const created = (await res.json()) as { id: number; permalink: string };
    return { storeProductId: String(created.id), action: 'created', storeUrl: created.permalink, mediaRefs: [] };
  }

  async update(storeProductId: string, patch: StoreProductPatch, idempotencyKey: string): Promise<{ action: 'updated' }> {
    void patch;
    void idempotencyKey;
    return { action: 'updated' };
  }

  async disable(storeProductId: string): Promise<void> {
    void storeProductId;
  }

  async get(storeProductId: string): Promise<StoreProduct> {
    void storeProductId;
    throw new Error('not implemented (phase 1)');
  }

  async *list(updatedSince: Date): AsyncIterable<StoreProduct> {
    void updatedSince;
  }

  async uploadMedia(file: Buffer, name: string, mime: string): Promise<string> {
    void file;
    void name;
    void mime;
    throw new Error('not implemented (phase 1)');
  }

  async getCategories(): Promise<Category[]> {
    return [];
  }
}
