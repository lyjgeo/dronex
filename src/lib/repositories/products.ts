import productData from '../../../data/products/index.json';
import type { Product } from '../types';
import { stripInactiveMarketplaceContent } from '../strip-inactive-marketplace-content';

const products = productData as Product[];

function cleanProduct(product: Product): Product {
  return {
    ...product,
    title: stripInactiveMarketplaceContent(product.title),
    metaTitle: stripInactiveMarketplaceContent(product.metaTitle),
    metaDescription: stripInactiveMarketplaceContent(product.metaDescription),
    pageTitle: stripInactiveMarketplaceContent(product.pageTitle),
    description: stripInactiveMarketplaceContent(product.description),
    contentHtml: stripInactiveMarketplaceContent(product.contentHtml),
  };
}

export async function listProducts(): Promise<Product[]> {
  return products.map(cleanProduct);
}

export async function getProduct(handle: string): Promise<Product | null> {
  const product = products.find((item) => item.handle === handle);
  return product ? cleanProduct(product) : null;
}

export async function getProductsByHandles(handles: string[]): Promise<Product[]> {
  const requested = new Set(handles);
  return products.filter((product) => requested.has(product.handle)).map(cleanProduct);
}

export async function searchProducts(query: string): Promise<Product[]> {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [];
  return products.filter((product) => [
    stripInactiveMarketplaceContent(product.title),
    product.vendor,
    product.type,
    stripInactiveMarketplaceContent(product.description).replace(/<[^>]*>/g, ' '),
    ...product.tags,
  ].join(' ').toLowerCase().includes(normalized)).map(cleanProduct);
}
