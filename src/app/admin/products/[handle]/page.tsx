import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AdminProductEditor } from '../../../../components/admin/product-editor';
import { getProduct, listProducts } from '../../../../lib/repositories/products';

export async function generateStaticParams() {
  const products = await listProducts();
  return products.map((product) => ({ handle: product.handle }));
}

export const metadata: Metadata = { title: '编辑产品' };

export default async function AdminProductPage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const product = await getProduct(handle);
  if (!product) notFound();
  return <AdminProductEditor product={product} />;
}
