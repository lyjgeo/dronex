import type { Metadata } from 'next';
import { SourcePage } from '../../../components/source-page';
import { getBlogDocument } from '../../../lib/repositories/articles';

export async function generateMetadata(): Promise<Metadata> {
  const document = await getBlogDocument();
  return { title: document.metaTitle || document.title, description: document.description };
}

export default async function BlogPage() {
  const document = await getBlogDocument();
  return <SourcePage document={document} />;
}
