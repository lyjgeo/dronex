import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SourcePage } from '../../../../components/source-page';
import { getArticle, listArticles } from '../../../../lib/repositories/articles';

interface ArticlePageProps {
  params: Promise<{ handle: string }>;
}

export async function generateStaticParams() {
  const articles = await listArticles();
  return articles.map((article) => ({ handle: article.handle }));
}

export async function generateMetadata({ params }: ArticlePageProps): Promise<Metadata> {
  const { handle } = await params;
  const article = await getArticle(handle);
  if (!article) return {};
  return {
    title: article.metaTitle,
    description: article.description,
    openGraph: { images: article.coverImage ? [article.coverImage] : [] },
  };
}

export default async function ArticlePage({ params }: ArticlePageProps) {
  const { handle } = await params;
  const article = await getArticle(handle);
  if (!article) notFound();
  return <SourcePage document={article} className="sq-article-page" />;
}
