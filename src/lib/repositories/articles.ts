import articleData from '../../../data/articles/index.json';
import blogData from '../../../data/source/blog.json';
import type { ContentPage, SourceDocument } from '../types';
import { stripInactiveMarketplaceContent } from '../strip-inactive-marketplace-content';

const articles = articleData as ContentPage[];

export async function listArticles(): Promise<ContentPage[]> {
  return articles;
}

export async function getArticle(handle: string): Promise<ContentPage | null> {
  const article = articles.find((item) => item.handle === handle);
  return article ?? null;
}

export async function getRelatedArticles(article: ContentPage, limit = 3): Promise<ContentPage[]> {
  return articles.filter((candidate) => candidate.handle !== article.handle).slice(0, limit);
}

export async function getBlogDocument(): Promise<SourceDocument> {
  const blog = blogData as SourceDocument;
  return {
    ...blog,
    title: stripInactiveMarketplaceContent(blog.title),
    description: stripInactiveMarketplaceContent(blog.description),
    contentHtml: stripInactiveMarketplaceContent(blog.contentHtml),
  };
}
