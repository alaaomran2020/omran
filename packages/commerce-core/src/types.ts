/** Adapter contract — every store integration must implement this exactly. */
export interface ProductPayload {
  id: string;
  version: number;
  title: string;
  description: string;
  price: number;
  currency: string;
  stock?: number;
  category?: string;
  tags?: string[];
  images: { buffer: Buffer; name: string; mime: string }[];
  attributes?: Record<string, string>;
}

export interface StoreProduct {
  storeProductId: string;
  title: string;
  price: number;
  stock: number;
  status: string;
  updatedAt: string;
  meta?: Record<string, unknown>;
}

export interface StoreProductPatch {
  title?: string;
  description?: string;
  price?: number;
  stock?: number;
  status?: string;
}

export interface Category {
  id: string;
  name: string;
  parentId?: string;
}

export interface PublishResult {
  storeProductId: string;
  action: 'created' | 'updated' | 'unchanged';
  storeUrl: string;
  mediaRefs: string[];
}

export interface CommerceAdapter {
  publish(product: ProductPayload, idempotencyKey: string): Promise<PublishResult>;
  update(storeProductId: string, patch: StoreProductPatch, idempotencyKey: string): Promise<{ action: 'updated' }>;
  disable(storeProductId: string): Promise<void>;
  get(storeProductId: string): Promise<StoreProduct>;
  list(updatedSince: Date): AsyncIterable<StoreProduct>;
  uploadMedia(file: Buffer, name: string, mime: string): Promise<string>;
  getCategories(): Promise<Category[]>;
}
