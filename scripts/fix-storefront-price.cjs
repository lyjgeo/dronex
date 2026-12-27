const fs = require('fs');
const p = 'src/components/storefront-product-override.tsx';
let s = fs.readFileSync(p, 'utf8');
const oldImport = "import { formatStorefrontMoney, isPublished } from '../lib/admin/store';";
const oldCall = 'formatStorefrontMoney(variant.price)';
if (!s.includes(oldImport) || !s.includes(oldCall)) {
  throw new Error('SOURCE_MISMATCH: original import or formatter not found; no changes made.');
}
const start = s.indexOf('        const priceElements = fragment.querySelectorAll<HTMLElement>(');
const marker = '          element.textContent = formatStorefrontMoney(variant.price);';
const pos = s.indexOf(marker, start);
const close = s.indexOf('        });', pos);
if (start < 0 || pos < 0 || close < 0) {
  throw new Error('PRICE_BLOCK_NOT_FOUND: no changes made.');
}
const end = close + '        });'.length;
const replacement = [
  `        const storefrontPrices = fragment.querySelectorAll<HTMLElement>('[ref="priceContainer"] .price bdi');`,
  `        const priceElements = storefrontPrices.length`,
  `          ? storefrontPrices`,
  `          : fragment.querySelectorAll<HTMLElement>(`,
  `              '.product__info-wrapper .price-item--regular, .product__info-wrapper [data-product-price], .product__info-wrapper .price-item',`,
  `            );`,
  `        priceElements.forEach((element) => {`,
  `          element.textContent = formatMoney(variant.price);`,
  `        });`
].join('\n');
const backup = p + '.backup-price-fix-' + new Date().toISOString().replace(/[:.]/g, '-');
fs.copyFileSync(p, backup);
s = s.replace(oldImport, "import { formatMoney, isPublished } from '../lib/admin/store';");
s = s.slice(0, start) + replacement + s.slice(end);
fs.writeFileSync(p, s, 'utf8');
console.log('PATCH SUCCESS');
console.log('Backup: ' + backup);
