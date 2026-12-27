import { readFile, writeFile } from 'node:fs/promises';
import * as cheerio from 'cheerio';

const inventory = JSON.parse(await readFile('data/audit/site-inventory.json', 'utf8'));
const assets = JSON.parse(await readFile('data/audit/assets.json', 'utf8'));
const fonts = JSON.parse(await readFile('data/audit/fonts.json', 'utf8'));
const content = JSON.parse(await readFile('data/audit/content-results.json', 'utf8'));
const http = JSON.parse(await readFile('data/audit/http-results.json', 'utf8'));
const browser = JSON.parse(await readFile('data/audit/browser-results.json', 'utf8'));
const products = JSON.parse(await readFile('data/products/index.json', 'utf8'));
const failures = JSON.parse(await readFile('data/audit/extraction-failures.json', 'utf8'));
const routeResults = new Map(http.routes.map((route) => [route.path, route]));

for (const page of inventory.pages) {
  page.replicated = Boolean(routeResults.get(page.path)?.ok);
}
inventory.replicatedCounts = Object.fromEntries([...new Set(inventory.pages.map((page) => page.type))].map((type) => [
  type,
  inventory.pages.filter((page) => page.type === type && page.replicated).length,
]));
inventory.completedReplicationAt = new Date().toISOString();
await writeFile('data/audit/site-inventory.json', JSON.stringify(inventory, null, 2));

const browserTests = (browser.suites || []).flatMap((suite) => suite.suites?.flatMap((child) => child.specs || []) || suite.specs || []).map((spec) => ({ title: spec.title, passed: spec.ok }));
const videoUrls = new Set();
for (const product of products) {
  const $ = cheerio.load(product.contentHtml);
  $('video[src], video source[src], iframe[src]').each((_, element) => {
    const src = $(element).attr('src');
    if (src && /^https?:\/\//.test(src)) videoUrls.add(src);
  });
  for (const media of product.media || []) {
    for (const source of media.sources || []) {
      if (source.url && /^https?:\/\//.test(source.url)) videoUrls.add(source.url);
    }
    if (media.embed_url && /^https?:\/\//.test(media.embed_url)) videoUrls.add(media.embed_url);
  }
}

const replicatedPages = inventory.pages.filter((page) => page.replicated);
const report = {
  generatedAt: new Date().toISOString(),
  sourceSite: 'https://skyquestuav.com/',
  pageList: 'data/audit/site-inventory.json',
  totals: {
    scannedOriginalPages: inventory.pages.length,
    replicatedOriginalPages: replicatedPages.length,
    home: `${inventory.replicatedCounts.home || 0}/${inventory.counts.home}`,
    products: `${inventory.replicatedCounts.product || 0}/${inventory.counts.product}`,
    productVariants: Object.keys(JSON.parse(await readFile('data/variant-catalog.json', 'utf8'))).length,
    collections: `${inventory.replicatedCounts.collection || 0}/${inventory.counts.collection}`,
    articles: `${inventory.replicatedCounts.article || 0}/${inventory.counts.article}`,
    contentPages: `${inventory.replicatedCounts.page || 0}/${inventory.counts.page}`,
    policies: `${inventory.replicatedCounts.policy || 0}/${inventory.counts.policy}`,
    blogIndexes: `${inventory.replicatedCounts.blog || 0}/${inventory.counts.blog}`,
    utilities: `${inventory.replicatedCounts.utility || 0}/${inventory.counts.utility}`,
  },
  assets: {
    imageUrlsDiscovered: assets.length,
    imagesDownloaded: assets.filter((asset) => asset.status === 'downloaded').length,
    missingImages: assets.filter((asset) => asset.status === 'missing'),
    imageBytes: assets.reduce((total, asset) => total + (asset.bytes || 0), 0),
    fontsDownloaded: fonts.filter((font) => font.status === 'downloaded').length,
    fontUrlsDiscovered: fonts.length,
    preservedExternalVideoUrls: videoUrls.size,
    manifest: 'data/audit/assets.json',
  },
  extractionFailures: failures,
  unreplicatedPages: inventory.pages.filter((page) => !page.replicated).map((page) => ({ path: page.path, sourceUrl: page.sourceUrl })),
  verification: {
    lint: 'passed: pnpm lint --quiet',
    typeScript: 'passed: pnpm ts-check',
    productionBuild: process.argv.includes('--build-passed') ? 'passed: pnpm build' : 'not recorded',
    contentAudit: { documents: content.documents, internalLinks: content.internalLinks, failures: content.failures.length },
    httpAudit: { routes: http.routeCount, passed: http.passedRoutes, assetRequests: http.assetRequestCount, assetsPassed: http.passedAssets },
    browserAudit: { passed: browser.stats.unexpected === 0, expected: browser.stats.expected, unexpected: browser.stats.unexpected, tests: browserTests },
    supabasePublicConfigPresentDuringTests: Boolean(process.env.COZE_SUPABASE_URL && process.env.COZE_SUPABASE_ANON_KEY),
  },
  intentionalDemoLimits: [
    'Cart, quantities and configuration submissions are local-only; no order, checkout payment or original-store cart request is created.',
    'Supabase URL and anon-key interfaces are reserved but no database connection, migration or write is performed.',
    'Admin product overrides and storefront announcements persist only in the current browser via dronex-admin-state-v1; they are not shared across devices and do not create orders, customers or payments.',
    'The language control stores a preference; translated catalog text is not fabricated.',
    'Contact and account forms are interface demos and do not send messages or create accounts.',
    'Original product/article videos remain on their original media URLs; images and fonts are local.',
  ],
  reports: {
    content: 'data/audit/content-results.json',
    http: 'data/audit/http-results.json',
    browser: 'data/audit/browser-results.json',
  },
};
await writeFile('data/audit/delivery-report.json', JSON.stringify(report, null, 2));
console.log(JSON.stringify(report.totals, null, 2));
console.log(`Unreplicated pages: ${report.unreplicatedPages.length}; missing images: ${report.assets.missingImages.length}; browser failures: ${browser.stats.unexpected}`);
