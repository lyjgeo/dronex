import type { Metadata } from 'next';
import { AdminContent } from '../../../components/admin/secondary-pages';
import { listArticles } from '../../../lib/repositories/articles';
import { listCollections } from '../../../lib/repositories/collections';
import { listPages } from '../../../lib/repositories/pages';

export const metadata: Metadata = { title: '内容' };

export default async function AdminContentPage() {
  const [collections, articles, pages] = await Promise.all([listCollections(), listArticles(), listPages()]);
  return (
    <AdminContent
      collections={collections.map((item) => ({ handle: item.handle, title: item.title, path: item.path, count: item.productHandles.length }))}
      articles={articles.map((item) => ({ handle: item.handle, title: item.title, path: item.path }))}
      pages={pages.map((item) => ({ handle: item.handle, title: item.title, path: item.path }))}
    />
  );
}
