'use client';

import type { Product, SourceDocument } from '../lib/types';
import { StorefrontProductOverride } from './storefront-product-override';

interface SourcePageProps {
  document: SourceDocument;
  product?: Product;
  className?: string;
}

export function SourcePage({ document, product, className = '' }: SourcePageProps) {
  const contentHtml = ['dji-zenmuse-l2-lidar', 'dji-zenmuse-l3-lidar-mapping-payload-for-matrice-400', 'dji-zenmuse-h30t-thermal-camera-payload-for-matrice-400-350-rtk-300-rtk', 'dji-zenmuse-p1'].includes(product?.handle ?? '')
    ? document.contentHtml.replace(/<slideshow-component\b[\s\S]*?<\/slideshow-component>/i, '')
    : document.contentHtml;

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
      <style>{`
        .sq-source-fragment [data-dx-editor-state="hidden"],
        .sq-source-fragment [data-dx-editor-state="deleted"] {
          display: none !important;
        }
      `}</style>
      <div
        className={`sq-source-fragment ${className}`}
        data-source-fragment
        data-product-handle={product?.handle}
        dangerouslySetInnerHTML={{ __html: contentHtml }}
      />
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
          dangerouslySetInnerHTML={{ __html: JSON.stringify(productPayload).replace(/</g, '\u003c') }}
        />
      )}
    </>
  );
}
