import type { Metadata } from 'next';
import { AdminOverview } from '../../components/admin/overview';
import { listArticles } from '../../lib/repositories/articles';
import { listCollections } from '../../lib/repositories/collections';
import { listPages } from '../../lib/repositories/pages';
import { listProducts } from '../../lib/repositories/products';

export const metadata: Metadata = { title: '主页' };

export default async function AdminHomePage() {
  const [products, collections, articles, pages] = await Promise.all([
    listProducts(), listCollections(), listArticles(), listPages(),
  ]);
  return <AdminOverview products={products} collectionCount={collections.length} articleCount={articles.length} contentPageCount={pages.length} />;
}
