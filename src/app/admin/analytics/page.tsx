import type { Metadata } from 'next';
import { AdminAnalytics } from '../../../components/admin/secondary-pages';
import { listProducts } from '../../../lib/repositories/products';

export const metadata: Metadata = { title: '分析' };

export default async function AdminAnalyticsPage() {
  const products = await listProducts();
  return <AdminAnalytics products={products} />;
}
