const fs = require('fs');
const p = 'src/components/storefront-product-override.tsx';
let s = fs.readFileSync(p, 'utf8');
const lines = fs.readFileSync(p, 'utf8').split(/\r?\n/);
const badStart = lines.findIndex(line => line.includes('const storefrontPrices ='));
const badEnd = lines.findIndex(line => line.includes('fragment.dataset.adminVariantId = String(variant.id);'));
if (badStart < 0 || badEnd < 0 || badEnd <= badStart) {
  throw new Error('EXPECTED_BROKEN_PRICE_BLOCK_NOT_FOUND; no changes made.');
}
if (!lines.some(line => line.includes("import { formatMoney, isPublished }"))) {
  throw new Error('EXPECTED_FORMATMONEY_IMPORT_NOT_FOUND; no changes made.');
}
const backup = p + '.backup-price-line-repair-' + Date.now();
fs.copyFileSync(p, backup);
const replacement = [
  `        const storefrontPrices = fragment.querySelectorAll<HTMLElement>('[ref="priceContainer"] .price bdi');`,
  '        const priceElements = storefrontPrices.length',
  '          ? storefrontPrices',
  '          : fragment.querySelectorAll<HTMLElement>(',
  "              '.product__info-wrapper .price-item--regular, .product__info-wrapper [data-product-price], .product__info-wrapper .price-item',",
  '            );',
  '        priceElements.forEach((element) => {',
  '          element.textContent = formatMoney(variant.price);',
  '        });',
  '        fragment.dataset.adminVariantId = String(variant.id);',
  '        fragment.dataset.adminPrice = String(variant.price);'
];
const out = lines.slice(0, badStart).concat(replacement, lines.slice(badEnd + 1));
fs.writeFileSync(p, out.join('\n'), 'utf8');
console.log('LINE REPAIR SUCCESS');
console.log('Backup: ' + backup);
