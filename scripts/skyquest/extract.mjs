import * as cheerio from 'cheerio';
import { applyBranding, replaceFooterBranding, replaceHeaderLogo } from './branding.mjs';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, access, stat } from 'node:fs/promises';
import path from 'node:path';

const BASE = 'https://skyquestuav.com';
const ROOT = process.cwd();
const CACHE = '/tmp/skyquest-cache';
const INVENTORY_INPUT = path.join(ROOT, 'scripts/skyquest/source-inventory.json');
const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.svg', '.avif']);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const hash = (value) => createHash('sha1').update(value).digest('hex');
const exists = (file) => access(file).then(() => true).catch(() => false);
const writeJson = async (relative, value) => {
  const target = path.join(ROOT, relative);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, JSON.stringify(value, null, 2));
};
const decode = (value) => value
  .replace(/&amp;/g, '&')
  .replace(/&quot;/g, '"')
  .replace(/&#39;/g, "'")
  .replace(/&apos;/g, "'");
const absoluteUrl = (value) => {
  const decoded = decode(value.trim());
  if (decoded.startsWith('//')) return `https:${decoded}`;
  if (decoded.startsWith('/')) return `${BASE}${decoded}`;
  return decoded;
};
const normalizedImageUrl = (value) => {
  try {
    const url = new URL(absoluteUrl(value));
    url.searchParams.delete('width');
    url.searchParams.delete('height');
    return url.toString();
  } catch {
    return null;
  }
};
const isImageUrl = (value) => {
  try {
    const url = new URL(absoluteUrl(value));
    return IMAGE_EXTENSIONS.has(path.extname(url.pathname).toLowerCase());
  } catch {
    return false;
  }
};

await mkdir(CACHE, { recursive: true });
async function fetchText(url) {
  const cacheFile = path.join(CACHE, `${hash(url)}.txt`);
  if (await exists(cacheFile)) return readFile(cacheFile, 'utf8');
  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; SQ frontend replication audit)' },
        signal: AbortSignal.timeout(45000),
      });
      if (response.ok) {
        const text = await response.text();
        await writeFile(cacheFile, text);
        await sleep(250);
        return text;
      }
      if (response.status !== 429 && response.status < 500) {
        throw new Error(`${response.status} ${url}`);
      }
    } catch (error) {
      if (attempt === 5) throw error;
    }
    await sleep(Math.min(20000, 1800 * (attempt + 1) ** 2));
  }
  throw new Error(`Unable to fetch ${url}`);
}
async function fetchJson(url) {
  return JSON.parse(await fetchText(url));
}
async function mapLimit(items, limit, worker) {
  let index = 0;
  const runners = Array.from({ length: limit }, async () => {
    while (index < items.length) {
      const current = index;
      index += 1;
      await worker(items[current], current);
    }
  });
  await Promise.all(runners);
}
function internalLinks($, root) {
  root.find('[href], [action], [poster], [src], [data-src], [srcset]').each((_, element) => {
    const node = $(element);
    for (const attribute of ['href', 'action', 'poster', 'src', 'data-src']) {
      const value = node.attr(attribute);
      if (!value) continue;
      if (value.startsWith(`${BASE}/`) || value === BASE) {
        node.attr(attribute, value.slice(BASE.length) || '/');
      } else if (value.startsWith('//cdn.shopify.com')) {
        node.attr(attribute, `https:${value}`);
      }
    }
  });
}
function sanitizeFragment($, root) {
  root.find('script[src], script[type="module"], template[shadowrootmode], noscript').remove();
  root.find('*').each((_, element) => {
    const node = $(element);
    for (const attribute of Object.keys(element.attribs || {})) {
      if (/^on/i.test(attribute) || ['nonce', 'integrity'].includes(attribute)) node.removeAttr(attribute);
      if (['href', 'src', 'action'].includes(attribute)) {
        const value = node.attr(attribute) || '';
        if (/^\s*javascript:/i.test(value)) node.removeAttr(attribute);
      }
    }
  });
  root.find('script').each((_, element) => {
    const script = $(element);
    const content = script.html() || '';
    if (/jdgm|judgeme|analytics|dataLayer/i.test(content)) {
      script.remove();
      return;
    }
    const type = (script.attr('type') || '').trim();
    if (!type || ['text/javascript', 'application/javascript'].includes(type)) {
      script.attr('data-sq-inline-script', '');
      if (type) script.attr('data-sq-script-type', type);
      script.attr('type', 'text/sq-script');
    }
  });
  internalLinks($, root);
  return root;
}
function documentParts(html) {
  const $ = cheerio.load(html);
  const main = $('#MainContent').first();
  sanitizeFragment($, main);
  const title = $('title').first().text().trim();
  const description = $('meta[name="description"]').attr('content') || '';
  const h1 = main.find('h1').first().text().replace(/\s+/g, ' ').trim();
  const images = main.find('img').length + main.find('video[poster]').length;
  return { $, main, title, description, h1, images };
}
function sourceUrl(pathname) {
  return `${BASE}${pathname}`;
}
function collectionIntro($, main) {
  const clone = main.clone();
  clone.find('.product-grid').each((_, grid) => {
    const section = $(grid).closest('.shopify-section');
    if (section.length) section.remove();
    else $(grid).remove();
  });
  clone.find('script').each((_, script) => {
    const content = $(script).html() || '';
    if (/product-grid|facets|filter|price-range/i.test(content)) $(script).remove();
  });
  return $.html(clone);
}
function collectFromHtml(html, set) {
  const $ = cheerio.load(html);
  $('[src], [data-src], [poster], [srcset], [style]').each((_, element) => {
    const node = $(element);
    for (const attribute of ['src', 'data-src', 'poster']) {
      const value = node.attr(attribute);
      if (value && isImageUrl(value)) {
        const normalized = normalizedImageUrl(value);
        if (normalized) set.add(normalized);
      }
    }
    const srcset = node.attr('srcset');
    if (srcset) {
      for (const candidate of srcset.split(',')) {
        const value = candidate.trim().split(/\s+/)[0];
        if (value && isImageUrl(value)) {
          const normalized = normalizedImageUrl(value);
          if (normalized) set.add(normalized);
        }
      }
    }
    const style = node.attr('style') || '';
    for (const match of style.matchAll(/url\(['"]?([^)'"]+)['"]?\)/gi)) {
      if (isImageUrl(match[1])) {
        const normalized = normalizedImageUrl(match[1]);
        if (normalized) set.add(normalized);
      }
    }
  });
}
function collectFromUnknown(value, set) {
  if (typeof value === 'string') {
    if (isImageUrl(value)) {
      const normalized = normalizedImageUrl(value);
      if (normalized) set.add(normalized);
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item) => collectFromUnknown(item, set));
    return;
  }
  if (value && typeof value === 'object') {
    Object.values(value).forEach((item) => collectFromUnknown(item, set));
  }
}

const inventory = applyBranding(JSON.parse(await readFile(INVENTORY_INPUT, 'utf8')));
const failures = [];
const products = [];
const collections = [];
const articles = [];
const pages = [];
const policies = [];
let layout = {};
let home = {};
let blog = {};
const entryByPath = new Map(inventory.pages.map((entry) => [entry.path, entry]));

console.log('Extracting shared layout and home...');
const homeHtml = await fetchText(`${BASE}/`);
const homeParts = documentParts(homeHtml);
const header = homeParts.$('header').first().clone();
const footer = homeParts.$('footer').first().clone();
sanitizeFragment(homeParts.$, header);
sanitizeFragment(homeParts.$, footer);
layout = {
  headerHtml: homeParts.$.html(header),
  footerHtml: homeParts.$.html(footer),
};
home = {
  path: '/',
  title: homeParts.title,
  description: homeParts.description,
  contentHtml: homeParts.$.html(homeParts.main),
};
entryByPath.get('/').extracted = true;
entryByPath.get('/').imageCount = homeParts.images;
entryByPath.get('/').name = homeParts.h1 || 'DRONEX';

const headCss = homeParts.$('head style').map((_, style) => homeParts.$(style).html() || '').get().join('\n\n');
await writeFile(path.join(ROOT, 'src/styles/skyquest/head.css'), headCss);
const cssLinks = homeParts.$('link[rel="stylesheet"][href]')
  .map((_, link) => absoluteUrl(homeParts.$(link).attr('href') || ''))
  .get()
  .filter((url) => /skyquestuav|cdn\.shopify\.com\/s\/files/.test(url) && !/portable-wallets|judgeme/i.test(url));
const uniqueCssLinks = [...new Set(cssLinks)];
for (let index = 0; index < uniqueCssLinks.length; index += 1) {
  const url = uniqueCssLinks[index];
  const filename = url.includes('base.css') ? 'base.css' : url.includes('overflow-list') ? 'overflow-list.css' : `compiled-${index}.css`;
  try {
    await writeFile(path.join(ROOT, 'src/styles/skyquest', filename), await fetchText(url));
  } catch (error) {
    failures.push({ type: 'css', url, error: String(error) });
  }
}

console.log(`Extracting ${inventory.counts.product} products...`);
const productEntries = inventory.pages.filter((entry) => entry.type === 'product');
await mapLimit(productEntries, 2, async (entry, index) => {
  try {
    const [data, html] = await Promise.all([
      fetchJson(`${entry.sourceUrl}.js`),
      fetchText(entry.sourceUrl),
    ]);
    const parts = documentParts(html);
    products.push({
      ...data,
      sourceUrl: entry.sourceUrl,
      metaTitle: parts.title,
      metaDescription: parts.description,
      pageTitle: parts.h1 || data.title,
      contentHtml: parts.$.html(parts.main),
      imageCount: parts.images,
    });
    entry.extracted = true;
    entry.name = data.title;
    entry.imageCount = parts.images;
    if ((index + 1) % 10 === 0) console.log(`  ${index + 1}/${productEntries.length} products`);
  } catch (error) {
    failures.push({ type: 'product', url: entry.sourceUrl, error: String(error) });
  }
});
products.sort((a, b) => a.title.localeCompare(b.title));

console.log(`Extracting ${inventory.counts.collection} collections...`);
const collectionEntries = inventory.pages.filter((entry) => entry.type === 'collection');
await mapLimit(collectionEntries, 2, async (entry) => {
  try {
    const [html, productData] = await Promise.all([
      fetchText(entry.sourceUrl),
      fetchJson(`${entry.sourceUrl}/products.json?limit=250`),
    ]);
    const parts = documentParts(html);
    const handle = entry.path.split('/').pop();
    const collectionImage = parts.$('meta[property="og:image"]').attr('content') || null;
    collections.push({
      handle,
      path: entry.path,
      title: parts.h1 || entry.name,
      metaTitle: parts.title,
      description: parts.description,
      image: collectionImage,
      productHandles: productData.products.map((product) => product.handle),
      contentHtml: parts.$.html(parts.main),
      introHtml: collectionIntro(parts.$, parts.main),
      imageCount: parts.images,
      sourceUrl: entry.sourceUrl,
    });
    entry.extracted = true;
    entry.itemCount = productData.products.length;
    entry.imageCount = parts.images;
    entry.name = parts.h1 || entry.name;
  } catch (error) {
    failures.push({ type: 'collection', url: entry.sourceUrl, error: String(error) });
  }
});
collections.sort((a, b) => a.handle.localeCompare(b.handle));

console.log('Extracting articles, pages, policies and blog...');
const contentEntries = inventory.pages.filter((entry) => ['article', 'page', 'policy', 'blog'].includes(entry.type));
await mapLimit(contentEntries, 2, async (entry) => {
  try {
    const html = await fetchText(entry.sourceUrl);
    const parts = documentParts(html);
    const time = parts.main.find('time').first();
    const record = {
      handle: entry.path.split('/').pop(),
      path: entry.path,
      title: parts.h1 || entry.name,
      metaTitle: parts.title,
      description: parts.description,
      publishedAt: time.attr('datetime') || null,
      publishedLabel: time.first().text().replace(/\s+/g, ' ').trim() || null,
      coverImage: parts.$('meta[property="og:image"]').attr('content') || null,
      contentHtml: parts.$.html(parts.main),
      imageCount: parts.images,
      sourceUrl: entry.sourceUrl,
    };
    if (entry.type === 'article') articles.push(record);
    else if (entry.type === 'page') pages.push(record);
    else if (entry.type === 'policy') policies.push(record);
    else blog = record;
    entry.extracted = true;
    entry.imageCount = parts.images;
    entry.name = record.title;
  } catch (error) {
    failures.push({ type: entry.type, url: entry.sourceUrl, error: String(error) });
  }
});
articles.sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));

console.log('Collecting image assets...');
const assetUrls = new Set();
for (const html of [layout.headerHtml, layout.footerHtml, home.contentHtml, blog.contentHtml]) collectFromHtml(html || '', assetUrls);
for (const item of [...products, ...collections, ...articles, ...pages, ...policies]) {
  collectFromHtml(item.contentHtml || '', assetUrls);
  collectFromHtml(item.introHtml || '', assetUrls);
  collectFromUnknown(item.images || [], assetUrls);
  collectFromUnknown(item.media || [], assetUrls);
  collectFromUnknown(item.featured_image || null, assetUrls);
  collectFromUnknown(item.image || null, assetUrls);
  collectFromUnknown(item.coverImage || null, assetUrls);
}
const assetList = [...assetUrls].sort();
const assets = [];
const assetMap = new Map();
console.log(`Downloading ${assetList.length} unique images...`);
await mapLimit(assetList, 4, async (url, index) => {
  const parsed = new URL(url);
  const extension = path.extname(parsed.pathname).toLowerCase() || '.img';
  const basename = path.basename(parsed.pathname, extension).replace(/[^a-zA-Z0-9._-]/g, '-').slice(-90);
  const filename = `${basename}-${hash(url).slice(0, 10)}${extension}`;
  const localPath = `/skyquest/images/${filename}`;
  const target = path.join(ROOT, 'public/skyquest/images', filename);
  const record = { sourceUrl: url, localPath, filename, status: 'pending', bytes: 0, error: null };
  try {
    if (!(await exists(target))) {
      const downloadUrl = new URL(url);
      if (/cdn\.shopify\.com/.test(downloadUrl.hostname) && !['.svg', '.gif'].includes(extension)) {
        downloadUrl.searchParams.set('width', '1600');
      }
      const response = await fetch(downloadUrl, { signal: AbortSignal.timeout(60000) });
      if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
      const buffer = Buffer.from(await response.arrayBuffer());
      await writeFile(target, buffer);
      record.bytes = buffer.length;
    }
    record.bytes = (await stat(target)).size;
    record.status = 'downloaded';
    assetMap.set(url, localPath);
  } catch (error) {
    record.status = 'missing';
    record.error = String(error);
  }
  assets.push(record);
  if ((index + 1) % 50 === 0) console.log(`  ${index + 1}/${assetList.length} images`);
});

const localize = (value) => {
  if (!value) return value;
  const normalized = normalizedImageUrl(value);
  return normalized && assetMap.get(normalized) ? assetMap.get(normalized) : value;
};
function localizeHtml(html) {
  if (!html) return html;
  const $ = cheerio.load(html, null, false);
  $('[src], [data-src], [poster], [srcset], [style], [href]').each((_, element) => {
    const node = $(element);
    for (const attribute of ['src', 'data-src', 'poster']) {
      const value = node.attr(attribute);
      if (value && isImageUrl(value)) node.attr(attribute, localize(value));
    }
    const srcset = node.attr('srcset');
    if (srcset) {
      const rewritten = srcset.split(',').map((candidate) => {
        const parts = candidate.trim().split(/\s+/);
        if (parts[0] && isImageUrl(parts[0])) parts[0] = localize(parts[0]);
        return parts.join(' ');
      }).join(', ');
      node.attr('srcset', rewritten);
    }
    const style = node.attr('style');
    if (style) {
      node.attr('style', style.replace(/url\(['"]?([^)'"]+)['"]?\)/gi, (match, url) => {
        if (!isImageUrl(url)) return match;
        return `url("${localize(url)}")`;
      }));
    }
    const href = node.attr('href');
    if (href && isImageUrl(href)) node.attr('href', localize(href));
  });
  return $.html($.root());
}
function localizeUnknown(value) {
  if (typeof value === 'string') return isImageUrl(value) ? localize(value) : value;
  if (Array.isArray(value)) return value.map(localizeUnknown);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, localizeUnknown(item)]));
  }
  return value;
}

layout = applyBranding(localizeUnknown(layout));
home = applyBranding(localizeUnknown(home));
blog = applyBranding(localizeUnknown(blog));
const localizedProducts = products.map((item) => applyBranding(localizeUnknown(item)));
const localizedCollections = collections.map((item) => applyBranding(localizeUnknown(item)));
const localizedArticles = articles.map((item) => applyBranding(localizeUnknown(item)));
const localizedPages = pages.map((item) => applyBranding(localizeUnknown(item)));
const localizedPolicies = policies.map((item) => applyBranding(localizeUnknown(item)));
for (const item of [home, blog, ...localizedProducts, ...localizedCollections, ...localizedArticles, ...localizedPages, ...localizedPolicies]) {
  if (item.contentHtml) item.contentHtml = localizeHtml(item.contentHtml);
  if (item.introHtml) item.introHtml = localizeHtml(item.introHtml);
}
layout.headerHtml = replaceHeaderLogo(localizeHtml(layout.headerHtml));
layout.footerHtml = replaceFooterBranding(localizeHtml(layout.footerHtml));

const collectionMap = new Map(localizedCollections.map((collection) => [collection.handle, collection]));
for (const product of localizedProducts) {
  product.collectionHandles = localizedCollections.filter((collection) => collection.productHandles.includes(product.handle)).map((collection) => collection.handle);
  product.collections = product.collectionHandles.map((handle) => collectionMap.get(handle)?.path).filter(Boolean);
}
for (const article of localizedArticles) {
  const handles = new Set();
  const $ = cheerio.load(article.contentHtml);
  $('a[href^="/products/"]').each((_, link) => {
    const handle = ($(link).attr('href') || '').split('/')[2]?.split(/[?#]/)[0];
    if (handle) handles.add(handle);
  });
  article.relatedProductHandles = [...handles];
}

const variantCatalog = Object.fromEntries(localizedProducts.flatMap((product) => product.variants.map((variant) => [String(variant.id), {
  productId: product.id,
  variantId: variant.id,
  handle: product.handle,
  title: product.title,
  variantTitle: variant.title,
  image: variant.featured_image?.src || product.featured_image || product.images?.[0] || null,
  price: variant.price,
  compareAtPrice: variant.compare_at_price || null,
  available: variant.available,
}])));
inventory.pages = inventory.pages.map(applyBranding);
inventory.counts.variants = Object.keys(variantCatalog).length;
inventory.counts.assets = assets.length;
inventory.counts.missingAssets = assets.filter((asset) => asset.status === 'missing').length;
inventory.counts.extractionFailures = failures.length;
inventory.completedExtractionAt = new Date().toISOString();
await Promise.all([
  writeJson('data/source/layout.json', layout),
  writeJson('data/source/home.json', home),
  writeJson('data/source/blog.json', blog),
  writeJson('data/products/index.json', localizedProducts),
  writeJson('data/collections/index.json', localizedCollections),
  writeJson('data/articles/index.json', localizedArticles),
  writeJson('data/pages/index.json', localizedPages),
  writeJson('data/policies/index.json', localizedPolicies),
  writeJson('data/variant-catalog.json', variantCatalog),
  writeJson('data/audit/site-inventory.json', inventory),
  writeJson('data/audit/assets.json', assets.sort((a, b) => a.sourceUrl.localeCompare(b.sourceUrl))),
  writeJson('data/audit/extraction-failures.json', failures),
]);
console.log(JSON.stringify({
  products: localizedProducts.length,
  collections: localizedCollections.length,
  articles: localizedArticles.length,
  pages: localizedPages.length,
  policies: localizedPolicies.length,
  images: assets.length,
  downloaded: assets.filter((asset) => asset.status === 'downloaded').length,
  missing: assets.filter((asset) => asset.status === 'missing').length,
  failures,
}, null, 2));
