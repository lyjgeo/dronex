import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CollectionExperience } from '../../../components/collection-experience';
import type { SortOrder } from '../../../components/collection-experience';
import { getCollection, getCollectionProducts, listCollections } from '../../../lib/repositories/collections';

interface CollectionPageProps {
  params: Promise<{ handle: string }>;
  searchParams: Promise<{ page?: string; sort_by?: string }>;
}

const sortOrders: SortOrder[] = ['featured', 'title-ascending', 'title-descending', 'price-ascending', 'price-descending'];

export async function generateStaticParams() {
  const collections = await listCollections();
  return collections.map((collection) => ({ handle: collection.handle }));
}

export async function generateMetadata({ params }: CollectionPageProps): Promise<Metadata> {
  const { handle } = await params;
  const collection = await getCollection(handle);
  if (!collection) return {};
  return { title: collection.metaTitle, description: collection.description };
}

export default async function CollectionPage({ params, searchParams }: CollectionPageProps) {
  const { handle } = await params;
  const query = await searchParams;
  const [collection, products] = await Promise.all([getCollection(handle), getCollectionProducts(handle)]);
  if (!collection) notFound();
  const initialSort = sortOrders.includes(query.sort_by as SortOrder) ? query.sort_by as SortOrder : 'featured';
  const initialPage = Math.max(1, Number(query.page) || 1);
  return <CollectionExperience collection={collection} products={products} initialPage={initialPage} initialSort={initialSort} />;
}
