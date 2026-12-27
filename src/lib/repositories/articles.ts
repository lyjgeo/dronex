import articleData from '../../../data/articles/index.json';
import blogData from '../../../data/source/blog.json';
import type { ContentPage, SourceDocument } from '../types';

const articles = articleData as ContentPage[];

export async function listArticles(): Promise<ContentPage[]> {
  return articles;
}

export async function getArticle(handle: string): Promise<ContentPage | null> {
  return articles.find((article) => article.handle === handle) || null;
}

export async function getRelatedArticles(article: ContentPage, limit = 3): Promise<ContentPage[]> {
  return articles.filter((candidate) => candidate.handle !== article.handle).slice(0, limit);
}

export async function getBlogDocument(): Promise<SourceDocument> {
  return blogData as SourceDocument;
}
