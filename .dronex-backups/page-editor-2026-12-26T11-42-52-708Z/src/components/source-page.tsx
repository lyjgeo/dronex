import type { Product, SourceDocument } from '../lib/types';
import { StorefrontProductOverride } from './storefront-product-override';
import { HomepageHeroRuntime } from './homepage-hero-runtime';

interface SourcePageProps {
  document: SourceDocument;
  product?: Product;
  className?: string;
}

export function SourcePage({ document, product, className = '' }: SourcePageProps) {
  const productPayload = product ? {
    id: product.id,
    handle: product.handle,
    title: product.title,
    featured_image: product.featured_image,
    variants: product.variants,
    options: product.options,
  } : null;

  return (
    <>
      <div
        className={`sq-source-fragment ${className}`}
        data-source-fragment
        dangerouslySetInnerHTML={{ __html: document.contentHtml }}
      />
      <HomepageHeroRuntime />
      {product && (
        <StorefrontProductOverride product={{
          handle: product.handle,
          title: product.title,
          available: product.available,
          variants: product.variants,
        }} />
      )}
      {productPayload && (
        <script
          id="sq-product-data"
          type="application/json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(productPayload).replace(/</g, '\\u003c') }}
        />
      )}
    </>
  );
}
