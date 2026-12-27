import pageData from '../../../data/pages/index.json';
import policyData from '../../../data/policies/index.json';
import homeData from '../../../data/source/home.json';
import layoutData from '../../../data/source/layout.json';
import type { ContentPage, SiteLayoutSource, SourceDocument } from '../types';

const pages = pageData as ContentPage[];
const policies = policyData as ContentPage[];

export async function getPage(handle: string): Promise<ContentPage | null> {
  return pages.find((page) => page.handle === handle) || null;
}

export async function listPages(): Promise<ContentPage[]> {
  return pages;
}

export async function getPolicy(handle: string): Promise<ContentPage | null> {
  return policies.find((policy) => policy.handle === handle) || null;
}

export async function getHomeDocument(): Promise<SourceDocument> {
  return homeData as SourceDocument;
}

export async function getSiteLayoutSource(): Promise<SiteLayoutSource> {
  return layoutData as SiteLayoutSource;
}
