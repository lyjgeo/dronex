'use client';

import { useEffect } from 'react';
import { formatMoney, isPublished } from '../lib/admin/store';
import type { Product } from '../lib/types';
import { useAdmin } from './admin-provider';

type StorefrontProduct = Pick<Product, 'handle' | 'title' | 'available' | 'variants'>;

export function StorefrontProductOverride({ product: sourceProduct }: { product: StorefrontProduct }) {
  const { state: adminState, isLoaded } = useAdmin();

  useEffect(() => {
    if (!isLoaded) return;
    const fragment = document.querySelector<HTMLElement>('.sq-source-fragment[data-source-fragment]');
    if (!fragment) return;
    const override = adminState.products[sourceProduct.handle];
    const published = isPublished(override);
    const variants = sourceProduct.variants.map((variant) => {
      const variantOverride = override?.variants?.[String(variant.id)];
      return {
        ...variant,
        price: variantOverride?.price ?? variant.price,
        available: published
          && (override?.available ?? sourceProduct.available)
          && (variantOverride?.available ?? variant.available),
      };
    });
    const resolvedTitle = override?.title ?? sourceProduct.title;
    const available = published && variants.some((variant) => variant.available);

    const apply = () => {
      const title = fragment.querySelector<HTMLElement>('.product__title h1')
        ?? fragment.querySelector<HTMLElement>('.product__title')
        ?? fragment.querySelector<HTMLElement>('h1');
      if (title) title.textContent = resolvedTitle;

      const idInput = fragment.querySelector<HTMLInputElement>('input[name="id"]');
      const selectedId = Number(idInput?.value);
      const variant = variants.find((candidate) => candidate.id === selectedId) ?? variants[0];
      if (variant) {
        const storefrontPrices = fragment.querySelectorAll<HTMLElement>(`[ref="priceContainer"] .price bdi`);
        const priceElements = storefrontPrices.length
          ? storefrontPrices
          : fragment.querySelectorAll<HTMLElement>(
              '.product__info-wrapper .price-item--regular, .product__info-wrapper [data-product-price], .product__info-wrapper .price-item',
            );
        priceElements.forEach((element) => {
          element.textContent = formatMoney(variant.price);
        });
        fragment.dataset.adminVariantId = String(variant.id);
        fragment.dataset.adminPrice = String(variant.price);
      }

      const unavailable = !published || !available || (variant ? !variant.available : true);
      fragment.classList.toggle('dx-product-unpublished', !published);
      fragment.dataset.adminStatus = published ? 'active' : override?.status ?? 'draft';
      fragment.querySelectorAll<HTMLButtonElement>('button[name="add"], .product-form__submit').forEach((button) => {
        button.disabled = unavailable;
        button.setAttribute('aria-disabled', String(unavailable));
      });

      let message = fragment.querySelector<HTMLParagraphElement>('.dx-product-admin-status');
      if (unavailable) {
        if (!message) {
          message = document.createElement('p');
          message.className = 'dx-product-admin-status';
          title?.insertAdjacentElement('afterend', message);
        }
        message.textContent = published ? 'This selection is currently unavailable.' : 'This product is not published on the storefront.';
      } else {
        message?.remove();
      }
    };

    apply();
    fragment.addEventListener('change', apply);
    return () => fragment.removeEventListener('change', apply);
  }, [adminState.products, isLoaded, sourceProduct]);

  return null;
}
