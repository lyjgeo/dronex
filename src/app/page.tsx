import type { Metadata } from 'next';
import { SourcePage } from '../components/source-page';
import { getHomeDocument } from '../lib/repositories/pages';

export async function generateMetadata(): Promise<Metadata> {
  const document = await getHomeDocument();
  return { title: document.title, description: document.description };
}

export default async function HomePage() {
  const document = await getHomeDocument();
  return <SourcePage document={document} />;
}
