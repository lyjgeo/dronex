import collectionData from '../../../data/collections/index.json';
import type { Collection } from '../types';
import { getProductsByHandles } from './products';

const collections = collectionData as Collection[];

export async function listCollections(): Promise<Collection[]> {
  return collections;
}

export async function getCollection(handle: string): Promise<Collection | null> {
  return collections.find((collection) => collection.handle === handle) || null;
}

export async function getCollectionProducts(handle: string) {
  const collection = await getCollection(handle);
  if (!collection) return [];
  const products = await getProductsByHandles(collection.productHandles);
  const positions = new Map(collection.productHandles.map((productHandle, index) => [productHandle, index]));
  return products.sort((a, b) => (positions.get(a.handle) || 0) - (positions.get(b.handle) || 0));
}
