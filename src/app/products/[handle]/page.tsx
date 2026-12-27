import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SourcePage } from '../../../components/source-page';
import { getProduct, listProducts } from '../../../lib/repositories/products';

interface ProductPageProps {
  params: Promise<{ handle: string }>;
}

export async function generateStaticParams() {
  const products = await listProducts();
  return products.map((product) => ({ handle: product.handle }));
}

export async function generateMetadata({ params }: ProductPageProps): Promise<Metadata> {
  const { handle } = await params;
  const product = await getProduct(handle);
  if (!product) return {};
  return {
    title: product.metaTitle,
    description: product.metaDescription,
    openGraph: { images: product.featured_image ? [product.featured_image] : [] },
  };
}

export default async function ProductPage({ params }: ProductPageProps) {
  const { handle } = await params;
  const product = await getProduct(handle);
  if (!product) notFound();
  return <SourcePage document={{ path: `/products/${handle}`, contentHtml: product.contentHtml }} product={product} />;
}
