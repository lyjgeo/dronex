import pageData from '../../../data/pages/index.json';
import policyData from '../../../data/policies/index.json';
import homeData from '../../../data/source/home.json';
import layoutData from '../../../data/source/layout.json';
import type { ContentPage, SiteLayoutSource, SourceDocument } from '../types';
import { stripInactiveMarketplaceContent } from '../strip-inactive-marketplace-content';

const pages = pageData as ContentPage[];
const policies = policyData as ContentPage[];

function cleanPage(page: ContentPage): ContentPage {
  return {
    ...page,
    title: stripInactiveMarketplaceContent(page.title),
    metaTitle: stripInactiveMarketplaceContent(page.metaTitle),
    description: stripInactiveMarketplaceContent(page.description),
    contentHtml: stripInactiveMarketplaceContent(page.contentHtml),
  };
}

export async function getPage(handle: string): Promise<ContentPage | null> {
  const page = pages.find((item) => item.handle === handle);
  return page ? cleanPage(page) : null;
}

export async function listPages(): Promise<ContentPage[]> {
  return pages.map(cleanPage);
}

export async function getPolicy(handle: string): Promise<ContentPage | null> {
  const policy = policies.find((item) => item.handle === handle);
  return policy ? cleanPage(policy) : null;
}

export async function getHomeDocument(): Promise<SourceDocument> {
  const home = homeData as SourceDocument;
  return {
    ...home,
    title: stripInactiveMarketplaceContent(home.title),
    metaTitle: stripInactiveMarketplaceContent(home.metaTitle),
    description: stripInactiveMarketplaceContent(home.description),
    contentHtml: stripInactiveMarketplaceContent(home.contentHtml),
  };
}

export async function getSiteLayoutSource(): Promise<SiteLayoutSource> {
  const layout = layoutData as SiteLayoutSource;
  return {
    ...layout,
    headerHtml: stripInactiveMarketplaceContent(layout.headerHtml),
    footerHtml: stripInactiveMarketplaceContent(layout.footerHtml),
  };
}
