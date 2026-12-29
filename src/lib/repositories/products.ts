import productData from '../../../data/products/index.json';
import type { Product } from '../types';

const products = productData as Product[];

export async function listProducts(): Promise<Product[]> {
  return products;
}

export async function getProduct(handle: string): Promise<Product | null> {
  return products.find((item) => item.handle === handle) ?? null;
}

export async function getProductsByHandles(handles: string[]): Promise<Product[]> {
  const requested = new Set(handles);
  return products.filter((product) => requested.has(product.handle));
}

export async function searchProducts(query: string): Promise<Product[]> {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [];
  return products.filter((product) => [
    product.title,
    product.vendor,
    product.type,
    (product.description || '').replace(/<[^>]*>/g, ' '),
    ...product.tags,
  ].join(' ').toLowerCase().includes(normalized));
}
