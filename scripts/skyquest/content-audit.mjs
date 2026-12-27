import * as cheerio from 'cheerio';
import { readFile, writeFile, access } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const readJson = async (file) => JSON.parse(await readFile(path.join(root, file), 'utf8'));
const [inventory, products, collections, articles, pages, policies, home, blog, layout, assets] = await Promise.all([
  readJson('data/audit/site-inventory.json'), readJson('data/products/index.json'), readJson('data/collections/index.json'),
  readJson('data/articles/index.json'), readJson('data/pages/index.json'), readJson('data/policies/index.json'),
  readJson('data/source/home.json'), readJson('data/source/blog.json'), readJson('data/source/layout.json'), readJson('data/audit/assets.json'),
]);
const documents = new Map([
  ['/', home.contentHtml], ['/blogs/guides', blog.contentHtml],
  ...products.map((item) => [`/products/${item.handle}`, item.contentHtml]),
  ...collections.map((item) => [item.path, `${item.introHtml}<div id="sq-collection-results"></div>`]),
  ...articles.map((item) => [item.path, item.contentHtml]),
  ...pages.map((item) => [item.path, item.contentHtml]),
  ...policies.map((item) => [item.path, item.contentHtml]),
  ['/search', '<main id="MainContent"></main>'], ['/cart', '<main id="MainContent"></main>'], ['/checkout', '<main id="MainContent"></main>'],
  ['/account/login', '<main id="MainContent"></main>'], ['/customer_authentication/redirect', '<main id="MainContent"></main>'],
]);
const failures = [];
const localImageReferences = new Set();
const externalImageReferences = [];
const internalLinks = new Set();
const idsByRoute = new Map();
for (const [route, html] of documents) {
  const $ = cheerio.load(html || '');
  idsByRoute.set(route, new Set($('[id]').map((_, element) => $(element).attr('id')).get()));
  if (!html || !$('#MainContent').length && !['/search', '/cart', '/checkout'].includes(route)) failures.push({ type: 'missing-main', route });
  $('[src], [srcset], [poster], a[href]').each((_, element) => {
    for (const attribute of ['src', 'poster']) {
      const value = $(element).attr(attribute);
      if (!value || !/\.(jpe?g|png|webp|gif|svg|avif)(\?|$)/i.test(value)) continue;
      if (value.startsWith('/skyquest/images/')) localImageReferences.add(value);
      else if (/^https?:\/\//.test(value)) externalImageReferences.push({ route, value });
    }
    const srcset = $(element).attr('srcset');
    if (srcset) for (const candidate of srcset.split(',')) {
      const value = candidate.trim().split(/\s+/)[0];
      if (value?.startsWith('/skyquest/images/')) localImageReferences.add(value);
      else if (value && /^https?:\/\//.test(value) && /\.(jpe?g|png|webp|gif|svg|avif)(\?|$)/i.test(value)) externalImageReferences.push({ route, value });
    }
    const href = $(element).attr('href');
    if (!href || !$(element).is('a')) return;
    if (href.startsWith('#') || /^(mailto:|tel:|javascript:|data:)/i.test(href)) return;
    try {
      const url = new URL(href, 'https://skyquestuav.com');
      if (!['skyquestuav.com', 'www.skyquestuav.com'].includes(url.hostname)) return;
      internalLinks.add(`${url.pathname}${url.search}${url.hash}`);
    } catch { failures.push({ type: 'invalid-link', route, href }); }
  });
}
for (const href of internalLinks) {
  const url = new URL(href, 'https://skyquestuav.com');
  if (url.pathname.startsWith('/skyquest/')) continue;
  const normalizedPath = url.pathname === '/es' ? '/' : url.pathname.startsWith('/es/') ? url.pathname.slice(3) : url.pathname;
  if (!documents.has(normalizedPath)) failures.push({ type: 'unknown-internal-route', href });
  if (url.hash && documents.has(normalizedPath) && !idsByRoute.get(normalizedPath)?.has(decodeURIComponent(url.hash.slice(1)))) {
    failures.push({ type: 'missing-anchor', href });
  }
}
for (const reference of localImageReferences) {
  if (!(await access(path.join(root, 'public', reference)).then(() => true).catch(() => false))) failures.push({ type: 'missing-local-image', reference });
}
for (const asset of assets) {
  if (asset.status !== 'downloaded') failures.push({ type: 'asset-not-downloaded', sourceUrl: asset.sourceUrl, error: asset.error });
  else if (!asset.localPath || !(await access(path.join(root, 'public', asset.localPath)).then(() => true).catch(() => false))) failures.push({ type: 'asset-file-missing', asset });
}
for (const product of products) {
  if (!product.contentHtml || !product.variants.length || !product.images.length) failures.push({ type: 'incomplete-product', handle: product.handle });
}
for (const article of articles) {
  const text = cheerio.load(article.contentHtml).text().replace(/\s+/g, ' ').trim();
  if (text.length < 300) failures.push({ type: 'incomplete-article', handle: article.handle, characters: text.length });
}
for (const collection of collections) {
  const inventoryItem = inventory.pages.find((item) => item.path === collection.path);
  if (inventoryItem?.itemCount !== collection.productHandles.length) failures.push({ type: 'collection-count-mismatch', handle: collection.handle });
}
for (const reference of externalImageReferences) failures.push({ type: 'external-rendered-image', ...reference });
const report = {
  generatedAt: new Date().toISOString(),
  documents: documents.size,
  products: products.length,
  variants: products.reduce((total, product) => total + product.variants.length, 0),
  collections: collections.length,
  articles: articles.length,
  pages: pages.length,
  policies: policies.length,
  uniqueLocalImageReferences: localImageReferences.size,
  manifestAssets: assets.length,
  internalLinks: internalLinks.size,
  failures,
};
await writeFile(path.join(root, 'data/audit/content-results.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
if (failures.length) process.exitCode = 1;
