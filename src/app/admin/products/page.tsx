import type { Metadata } from 'next';
import { AdminProducts } from '../../../components/admin/products';
import { listProducts } from '../../../lib/repositories/products';

export const metadata: Metadata = { title: '产品' };

export default async function AdminProductsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const [products, params] = await Promise.all([listProducts(), searchParams]);
  return <AdminProducts products={products} initialQuery={params.q ?? ''} />;
}
