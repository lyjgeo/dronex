import collectionData from '../../../data/collections/index.json';
import type { Collection } from '../types';
import { getProductsByHandles } from './products';
import { stripInactiveMarketplaceContent } from '../strip-inactive-marketplace-content';

const collections = collectionData as Collection[];

function cleanCollection(collection: Collection): Collection {
  return {
    ...collection,
    title: stripInactiveMarketplaceContent(collection.title),
    metaTitle: stripInactiveMarketplaceContent(collection.metaTitle),
    description: stripInactiveMarketplaceContent(collection.description),
    contentHtml: stripInactiveMarketplaceContent(collection.contentHtml),
    introHtml: stripInactiveMarketplaceContent(collection.introHtml),
  };
}

export async function listCollections(): Promise<Collection[]> {
  return collections.map(cleanCollection);
}

export async function getCollection(handle: string): Promise<Collection | null> {
  const collection = collections.find((item) => item.handle === handle);
  return collection ? cleanCollection(collection) : null;
}

export async function getCollectionProducts(handle: string) {
  const collection = await getCollection(handle);
  if (!collection) return [];
  const products = await getProductsByHandles(collection.productHandles);
  const positions = new Map(collection.productHandles.map((productHandle, index) => [productHandle, index]));
  return products.sort((a, b) => (positions.get(a.handle) || 0) - (positions.get(b.handle) || 0));
}
