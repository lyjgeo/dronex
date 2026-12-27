import { readFile, writeFile } from 'node:fs/promises';

const inventory = JSON.parse(await readFile('data/audit/site-inventory.json', 'utf8'));
const assets = JSON.parse(await readFile('data/audit/assets.json', 'utf8'));
const fonts = JSON.parse(await readFile('data/audit/fonts.json', 'utf8'));
const products = JSON.parse(await readFile('data/products/index.json', 'utf8'));
const origin = `http://localhost:${process.env.DEPLOY_RUN_PORT || 5000}`;
const routes = inventory.pages.map((page) => ({ path: page.path, type: page.type, sourceUrl: page.sourceUrl }));
routes.push(
  { path: '/collections/all?page=2', type: 'pagination', expectedCards: 24 },
  { path: '/collections/all?page=3', type: 'pagination', expectedCards: 11 },
  { path: '/collections/all?page=2&sort_by=price-ascending', type: 'pagination', expectedCards: 24 },
  { path: '/search?q=Matrice+400', type: 'search' },
  { path: '/checkout', type: 'demo' },
  { path: '/account/login', type: 'account' },
  { path: '/admin', type: 'admin' },
  { path: '/admin/products', type: 'admin' },
  { path: `/admin/products/${products[0].handle}`, type: 'admin' },
  { path: '/admin/orders', type: 'admin' },
  { path: '/admin/customers', type: 'admin' },
  { path: '/admin/content', type: 'admin' },
  { path: '/admin/analytics', type: 'admin' },
  { path: '/admin/settings', type: 'admin' },
  { path: '/es', type: 'fallback' },
  { path: '/es/products/dji-flycart-100-fc100', type: 'fallback' },
  { path: '/es/products/dji-db2212-intelligent-flight-battery-for-flycart-100-fc100', type: 'fallback' },
  { path: '/customer_authentication/redirect', type: 'fallback' },
);

async function mapLimit(items, limit, worker) {
  let index = 0;
  await Promise.all(Array.from({ length: limit }, async () => {
    while (index < items.length) {
      const current = index;
      index += 1;
      await worker(items[current], current);
    }
  }));
}

function markerMatches(route, body) {
  if (route.type === 'product') return body.includes('id="sq-product-data"') && body.includes('id="MainContent"');
  if (route.type === 'collection' || route.type === 'pagination') return body.includes('id="sq-collection-results"');
  if (route.type === 'search') return body.includes('sq-product-card') && body.includes('Matrice 400');
  if (route.type === 'admin') return body.includes('id="admin-content"') && body.includes('dx-admin__sidebar');
  if (route.type === 'fallback') return !body.includes('This page could not be found');
  return body.includes('id="MainContent"') && !body.includes('This page could not be found');
}

const routeResults = [];
await mapLimit(routes, 6, async (route) => {
  const started = performance.now();
  try {
    const response = await fetch(`${origin}${route.path}`);
    const body = await response.text();
    const cardCount = (body.match(/class="sq-product-card"/g) || []).length;
    const marker = markerMatches(route, body);
    const cardMismatch = route.expectedCards !== undefined && cardCount !== route.expectedCards;
    routeResults.push({
      ...route,
      status: response.status,
      ok: response.ok && marker && !cardMismatch,
      marker,
      cardCount: route.expectedCards !== undefined ? cardCount : undefined,
      finalPath: new URL(response.url).pathname + new URL(response.url).search,
      durationMs: Math.round(performance.now() - started),
    });
  } catch (error) {
    routeResults.push({ ...route, status: 0, ok: false, error: error instanceof Error ? error.message : String(error) });
  }
});

const assetResults = [];
const assetEntries = [...assets, ...fonts].filter((asset) => asset.status === 'downloaded' && asset.localPath);
await mapLimit(assetEntries, 12, async (asset) => {
  try {
    const response = await fetch(`${origin}${asset.localPath}`, { method: 'HEAD' });
    assetResults.push({ localPath: asset.localPath, status: response.status, ok: response.ok });
  } catch (error) {
    assetResults.push({ localPath: asset.localPath, status: 0, ok: false, error: error instanceof Error ? error.message : String(error) });
  }
});

const failedRoutes = routeResults.filter((result) => !result.ok);
const failedAssets = assetResults.filter((result) => !result.ok);
const report = {
  generatedAt: new Date().toISOString(),
  origin,
  routeCount: routeResults.length,
  originalRouteCount: inventory.pages.length,
  passedRoutes: routeResults.length - failedRoutes.length,
  assetRequestCount: assetResults.length,
  passedAssets: assetResults.length - failedAssets.length,
  failedRoutes,
  failedAssets,
  routes: routeResults,
};
await writeFile('data/audit/http-results.json', JSON.stringify(report, null, 2));
console.log(JSON.stringify({ ...report, routes: undefined }, null, 2));
if (failedRoutes.length || failedAssets.length) process.exitCode = 1;
