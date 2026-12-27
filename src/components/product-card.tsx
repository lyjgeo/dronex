'use client';

import { applyProductOverride, isPublished } from '../lib/admin/store';
import { formatMoney } from '../lib/format';
import type { Product } from '../lib/types';
import { useAdmin } from './admin-provider';

export function ProductCard({ product: sourceProduct }: { product: Product }) {
  const { state: adminState } = useAdmin();
  const override = adminState.products[sourceProduct.handle];
  const product = applyProductOverride(sourceProduct, override);
  if (!isPublished(override)) return null;
  const compareAt = product.compare_at_price_max && product.compare_at_price_max > product.price_min
    ? product.compare_at_price_max
    : null;
  return (
    <article className="sq-product-card">
      <a className="sq-product-card__media" href={`/products/${product.handle}`} aria-label={product.title}>
        {product.featured_image ? (
          <img src={product.featured_image} alt={product.title} loading="lazy" width={800} height={800} />
        ) : (
          <span>No image available</span>
        )}
        {!product.available && <span className="sq-product-card__badge">Sold out</span>}
      </a>
      <div className="sq-product-card__content">
        <a className="sq-product-card__title" href={`/products/${product.handle}`}>{product.title}</a>
        <div className="sq-product-card__price">
          <span>{product.price_min !== product.price_max ? 'From ' : ''}{formatMoney(product.price_min)}</span>
          {compareAt && <s>{formatMoney(compareAt)}</s>}
        </div>
      </div>
    </article>
  );
}
