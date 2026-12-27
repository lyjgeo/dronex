import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SourcePage } from '../../../components/source-page';
import { getPage } from '../../../lib/repositories/pages';
import pageData from '../../../../data/pages/index.json';

interface ContentPageProps {
  params: Promise<{ handle: string }>;
}

export function generateStaticParams() {
  return pageData.map((page) => ({ handle: page.handle }));
}

export async function generateMetadata({ params }: ContentPageProps): Promise<Metadata> {
  const { handle } = await params;
  const page = await getPage(handle);
  if (!page) return {};
  return { title: page.metaTitle, description: page.description };
}

export default async function IndependentPage({ params }: ContentPageProps) {
  const { handle } = await params;
  const page = await getPage(handle);
  if (!page) notFound();
  return <SourcePage document={page} />;
}
