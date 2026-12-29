const { test, expect } = require('@playwright/test');
const fs = require('node:fs');

const products = JSON.parse(fs.readFileSync('data/products/index.json', 'utf8'));
const articles = JSON.parse(fs.readFileSync('data/articles/index.json', 'utf8'));
const standardProduct = products.find((product) => product.handle === 'autel-evo-max-4t-v2-thermal-drone-bundle-1-5-batteries');
const customProduct = products.find((product) => product.handle.startsWith('dji-matrice-400-rtk-standard-bundle'));

async function settle(page) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(500);
}

test('desktop navigation, localized images, search and cart drawer', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  await page.goto('/');
  await settle(page);
  await expect(page.locator('#MainContent')).toBeVisible();
  await expect(page.locator('header .header-logo')).toBeVisible();
  const brokenImages = await page.locator('img').evaluateAll((images) => images.filter((image) => image.complete && image.naturalWidth === 0).map((image) => image.currentSrc || image.src));
  expect(brokenImages).toEqual([]);
  const menu = page.locator('.menu-list__list-item').filter({ has: page.locator('.menu-list__disclosure') }).first();
  await menu.locator('.menu-list__disclosure').click();
  await expect(menu.locator('.menu-list__disclosure')).toHaveAttribute('aria-expanded', 'true');
  await expect(menu.locator('.menu-list__submenu').first()).toBeVisible();
  await menu.locator('.menu-list__disclosure').click();
  await page.locator('[data-testid="cart-drawer-trigger"]').click();
  await expect(page.locator('.sq-local-cart')).toBeVisible();
  await expect(page.locator('.sq-local-cart__empty')).toBeVisible();
  await page.getByRole('dialog', { name: 'Shopping cart' }).getByRole('button', { name: 'Close cart' }).click();
  await page.goto('/search?q=Matrice+400');
  await settle(page);
  await expect(page.locator('.sq-product-card').first()).toBeVisible();
  expect(await page.locator('.sq-product-card').count()).toBeGreaterThan(3);
  expect(errors).toEqual([]);
});

test('mobile navigation opens and closes with complete menu content', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await settle(page);
  const drawer = page.locator('header-drawer details.menu-drawer-container');
  await drawer.locator(':scope > summary').first().click();
  await expect(drawer).toHaveAttribute('open', '');
  await expect(drawer.locator('a[href="/collections/drones"]').first()).toBeAttached();
  await expect(drawer.locator('a[href="/collections/accessories"]').first()).toBeAttached();
  await drawer.locator('.menu-drawer__close-button').first().click();
  await expect(drawer).not.toHaveAttribute('open', '');
});

test('collection deep pagination, sorting, filtering and direct URLs', async ({ page }) => {
  await page.goto('/collections/all?page=3');
  await settle(page);
  await expect(page.locator('.sq-product-card')).toHaveCount(11);
  await expect(page.getByRole('button', { name: 'Go to page 3', exact: true })).toHaveAttribute('aria-current', 'page');
  await page.locator('.sq-collection-sort select').selectOption('price-ascending');
  await expect(page).toHaveURL(/sort_by=price-ascending/);
  await expect(page).not.toHaveURL(/page=3/);
  await expect(page.locator('.sq-product-card')).toHaveCount(24);
  await page.getByRole('button', { name: 'Go to page 3', exact: true }).click();
  await expect(page).toHaveURL(/page=3/);
  await expect(page.locator('.sq-product-card')).toHaveCount(11);
  await page.locator('.sq-filter').first().locator('summary').click();
  await page.getByRole('checkbox', { name: /In stock/ }).check();
  await expect(page.locator('.sq-product-card')).toHaveCount(24);
  await expect(page.locator('.sq-collection-count')).toContainText('56 items');
  await page.getByRole('button', { name: 'Clear all' }).click();
  await page.goto('/collections/all?page=2');
  await settle(page);
  await expect(page.locator('.sq-product-card')).toHaveCount(24);
  await expect(page.getByRole('button', { name: 'Go to page 2', exact: true })).toHaveAttribute('aria-current', 'page');
});

test('variant deep link, quantity, gallery zoom and local add-to-cart', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const variant = standardProduct.variants[2];
  await page.goto(`/products/${standardProduct.handle}?variant=${variant.id}`);
  await settle(page);
  const form = page.locator('form[data-type="add-to-cart-form"]').first();
  await expect(form.locator('input[name="id"]')).toHaveValue(String(variant.id));
  const quantity = form.locator('input[name="quantity"]').first();
  await quantity.fill('2');
  await quantity.dispatchEvent('input');
  await form.evaluate((element) => element.requestSubmit());
  await expect(page.locator('.sq-local-cart')).toBeVisible();
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('skyquest-demo-cart-v1') || '[]'));
  const line = stored.find((item) => String(item.variantId) === String(variant.id));
  expect(line, 'selected variant must be stored').toBeTruthy();
  expect(line.quantity).toBe(2);
  await page.getByRole('dialog', { name: 'Shopping cart' }).getByRole('button', { name: 'Close cart' }).click();
  const zoom = page.locator('.product-media-container__zoom-button').first();
  if (await zoom.count()) {
    await zoom.click();
    await expect(page.locator('dialog[open]').first()).toBeVisible();
    await page.locator('dialog[open] .dialog-zoomed-gallery__close-button').first().click();
    await expect(page.locator('dialog[open]')).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});

test('custom multi-item configurator adds real variants without a network order', async ({ page }) => {
  const originalRequests = [];
  page.on('request', (request) => {
    if (request.url().includes('skyquestuav.com') && request.url().includes('/cart/')) originalRequests.push(request.url());
  });
  await page.goto(`/products/${customProduct.handle}`);
  await settle(page);
  await page.evaluate(() => localStorage.removeItem('skyquest-demo-cart-v1'));
  const addButton = page.locator('form#m400-config button[type="submit"]').first();
  await expect(addButton).toBeVisible();
  await addButton.click();
  await expect(page).toHaveURL(/\/cart$/);
  await settle(page);
  await expect(page.locator('.sq-local-cart__line').first()).toBeVisible();
  expect(await page.locator('.sq-local-cart__line').count()).toBeGreaterThan(1);
  expect(originalRequests).toEqual([]);
});

test('language interface, article and policy deep routes remain interactive', async ({ page }) => {
  await page.goto('/');
  await settle(page);
  const language = page.locator('button[name="language_code"][value="es"]').last();
  await language.click();
  await expect(page.locator('.sq-runtime-toast')).toContainText('Language preference saved');
  expect(await page.evaluate(() => localStorage.getItem('sq-demo-language'))).toBe('es');
  await page.goto(`/blogs/guides/${articles[0].handle}`);
  await settle(page);
  await expect(page.locator('#MainContent')).toBeVisible();
  expect((await page.locator('#MainContent').innerText()).length).toBeGreaterThan(3000);
  await page.goto('/policies/shipping-policy');
  await settle(page);
  await expect(page.locator('#MainContent')).toContainText('Shipping');
});

test('DRONEX and Victor Li branding is consistent across content and metadata', async ({ page }) => {
  await page.goto('/');
  await settle(page);
  await expect(page).toHaveTitle(/DRONEX/);
  const homeText = await page.locator('body').innerText();
  expect(homeText).toContain('DRONEX');
  const homeStory = page.locator('#meet-jack-li');
  await expect(homeStory).toHaveAttribute('data-dx-editor-state', 'hidden');
  expect(await homeStory.textContent()).toContain('Meet Victor Li');
  expect(homeText).not.toMatch(/SQ\s+Drones|Jack Li|JACK LI|\bJack\b|\bJACK\b/i);
  await page.goto('/pages/about-sq-drones');
  await settle(page);
  const aboutText = await page.locator('#MainContent').innerText();
  expect(aboutText).toContain('Victor Li');
  expect(aboutText).not.toMatch(/SQ\s+Drones|Jack Li|JACK LI|\bJack\b|\bJACK\b/i);
  const contactLinks = await page.locator('a[href^="mailto:"]').evaluateAll((links) => links.map((link) => link.getAttribute('href') || ''));
  expect(contactLinks.length).toBeGreaterThan(0);
  expect(contactLinks.every((href) => href === 'mailto:sales@dronexchina.com')).toBe(true);
  expect(aboutText).toContain('Dronex China based in Hong Kong');
  await page.goto('/pages/contact');
  await settle(page);
  await expect(page.locator('#MainContent')).toContainText('Dronex China based in Hong Kong');
  await expect(page.locator('#MainContent')).toContainText('sales@dronexchina.com');
});

test('DRONEX logo and coordinated desktop/mobile brand colors render correctly', async ({ page }) => {
  await page.goto('/');
  await settle(page);
  const logo = page.locator('header .dronex-header-logo');
  await expect(logo).toBeVisible();
  await expect(logo).toHaveAttribute('src', '/dronex-logo.webp');
  await expect(logo).toHaveAttribute('alt', 'DRONEX - Home');
  expect(await logo.evaluate((image) => image.complete && image.naturalWidth > 0)).toBe(true);
  expect(await logo.evaluate((image) => Math.round(image.getBoundingClientRect().width))).toBe(72);
  const desktopColors = await page.evaluate(() => ({
    header: getComputedStyle(document.querySelector('header-component')).backgroundColor,
    navigation: getComputedStyle(document.querySelector('.menu-list__link')).color,
    footer: getComputedStyle(document.querySelector('.sq-source-footer footer')).backgroundColor,
  }));
  expect(desktopColors.header).toBe('rgb(6, 43, 79)');
  expect(desktopColors.navigation).toBe('rgb(255, 255, 255)');
  expect(desktopColors.footer).toBe('rgb(4, 29, 53)');
  await expect(page.locator('.sq-source-footer')).toContainText('Dronex China based in Hong Kong');
  await expect(page.locator('.sq-source-footer a[href="mailto:sales@dronexchina.com"]')).toBeVisible();
  await expect(page.locator('link[rel="icon"][type="image/svg+xml"]')).toHaveAttribute('href', '/dronex-mark.svg');

  await page.goto('/search');
  await settle(page);
  const buttonColors = await page.locator('.sq-search-form button').evaluate((button) => ({
    background: getComputedStyle(button).backgroundColor,
    text: getComputedStyle(button).color,
  }));
  expect(buttonColors.background).toBe('rgb(7, 59, 101)');
  expect(buttonColors.text).toBe('rgb(255, 255, 255)');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await settle(page);
  await expect(logo).toBeVisible();
  expect(await logo.evaluate((image) => Math.round(image.getBoundingClientRect().width))).toBe(56);
});

test('server-rendered header stays in its final position before hydration', async ({ browser, baseURL }) => {
  const desktop = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1440, height: 1000 } });
  const desktopPage = await desktop.newPage();
  await desktopPage.goto(baseURL || '/', { waitUntil: 'domcontentloaded' });
  await expect(desktopPage.locator('#header-component')).toHaveAttribute('data-menu-style', 'menu');
  await expect(desktopPage.locator('header-menu')).toBeVisible();
  await expect(desktopPage.locator('.header__drawer').first()).toBeHidden();
  const desktopLogo = await desktopPage.locator('.header-logo').boundingBox();
  expect(desktopLogo).not.toBeNull();
  expect(desktopLogo.x).toBeLessThan(180);
  await desktop.close();

  const mobile = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const mobilePage = await mobile.newPage();
  await mobilePage.goto(baseURL || '/', { waitUntil: 'domcontentloaded' });
  await expect(mobilePage.locator('header-menu')).toBeHidden();
  await expect(mobilePage.locator('.header__drawer').first()).toBeVisible();
  const mobileLogo = await mobilePage.locator('.header-logo').boundingBox();
  expect(mobileLogo).not.toBeNull();
  expect(Math.abs(mobileLogo.x + mobileLogo.width / 2 - 195)).toBeLessThanOrEqual(2);
  await mobile.close();
});

test('DX branding, footer cleanup and black mission finder copy are consistent', async ({ page }) => {
  await page.goto('/');
  await settle(page);
  const layout = JSON.parse(fs.readFileSync('data/source/layout.json', 'utf8'));
  expect(layout.footerHtml).not.toContain('(by SkyQuest UAV Tech Inc.)');
  const bodyText = await page.locator('body').innerText();
  expect(bodyText).not.toMatch(/\bSQ\b/);
  for (const selector of ['.sq-finder-kicker', '#sq-finder-title', '[data-finder-intro]']) {
    await expect(page.locator(selector)).toHaveCSS('color', 'rgb(0, 0, 0)');
  }
  await page.goto('/policies/refund-policy');
  await settle(page);
  expect(await page.locator('body').innerText()).toContain('DX Shield');
  expect(await page.locator('body').innerText()).not.toMatch(/\bSQ\b/);
});

test('admin product edits synchronize the collection, product page and local cart', async ({ page }) => {
  const runtimeErrors = [];
  page.on('pageerror', (error) => runtimeErrors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') runtimeErrors.push(message.text()); });  const variant = standardProduct.variants[0];
  const localTitle = 'DX Local Sync Drone Bundle';
  await page.goto(`/admin/products/${standardProduct.handle}`);
  await expect(page.getByRole('heading', { name: standardProduct.title, exact: true })).toBeVisible();
  await page.getByLabel('产品标题', { exact: true }).fill(localTitle);
  await page.locator('.dx-admin-price-input input').first().fill('123.45');
  await page.getByRole('button', { name: '保存' }).click();
  await expect(page.locator('.dx-admin-save-status')).toContainText('修改已保存');
  const adminState = await page.evaluate(() => JSON.parse(localStorage.getItem('dronex-admin-state-v1') || 'null'));
  expect(adminState.products[standardProduct.handle].title).toBe(localTitle);
  expect(adminState.products[standardProduct.handle].variants[String(variant.id)].price).toBe(12345);

  await page.goto('/collections/all');
  await settle(page);
  expect(runtimeErrors).toEqual([]);
  const card = page.locator('.sq-product-card').filter({ hasText: localTitle });
  await expect(card).toHaveCount(1);
  await expect(card.locator('.sq-product-card__title')).toHaveText(localTitle);
  await expect(card.locator('.sq-product-card__price')).toContainText('$123.45');

  await page.goto(`/products/${standardProduct.handle}?variant=${variant.id}`);
  await settle(page);
  await expect(page.getByRole('heading', { name: localTitle, exact: true }).first()).toBeVisible();
  const form = page.locator('form[data-type="add-to-cart-form"]').first();
  await expect(form.locator('input[name="id"]')).toHaveValue(String(variant.id));
  await form.evaluate((element) => element.requestSubmit());
  await expect(page.locator('.sq-local-cart')).toBeVisible();
  const cart = await page.evaluate(() => JSON.parse(localStorage.getItem('skyquest-demo-cart-v1') || '[]'));
  const line = cart.find((item) => String(item.variantId) === String(variant.id));
  expect(line.title).toBe(localTitle);
  expect(line.price).toBe(12345);
});

test('admin overview, settings announcement, empty states and mobile navigation work', async ({ page }) => {
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: '欢迎管理 DRONEX', exact: true })).toBeVisible();
  await expect(page.locator('.sq-source-header')).toBeHidden();
  await expect(page.locator('.sq-source-footer')).toBeHidden();
  await expect(page.locator('.dx-admin__sidebar')).toBeVisible();
  await expect(page.locator('.dx-admin__sidebar')).toHaveCSS('background-color', 'rgb(21, 27, 35)');
  await expect(page.locator('.dx-admin__workspace')).toHaveCSS('margin-left', '248px');
  await expect(page.locator('.dx-admin-stats')).toContainText('59');
  await expect(page.locator('.dx-admin-stats')).toContainText('111');
  await expect(page.locator('body')).not.toContainText('总销售额');

  await page.goto('/admin/content');
  await expect(page.getByRole('heading', { name: '内容', exact: true })).toBeVisible();
  await page.goto('/admin/analytics');
  await expect(page.getByRole('heading', { name: '分析', exact: true })).toBeVisible();
  await expect(page.locator('body')).not.toContainText('模拟数据');

  await page.goto('/admin/settings');
  await page.getByLabel('前台公告').fill('DX local settings synchronized');
  await page.getByRole('button', { name: '保存设置' }).first().click();
  await page.goto('/');
  await expect(page.locator('.dx-store-announcement')).toHaveText('DX local settings synchronized');

  await page.goto('/admin/orders');
  await expect(page.getByRole('heading', { name: '还没有订单或购物车商品', exact: true })).toBeVisible();
  await page.goto('/admin/customers');
  await expect(page.getByRole('heading', { name: '暂无客户数据', exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/admin');
  await page.getByRole('button', { name: '打开管理导航' }).click();
  await page.getByRole('link', { name: '订单', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/orders$/);
});
