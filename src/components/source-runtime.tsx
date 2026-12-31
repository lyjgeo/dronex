'use client';

import { useEffect } from 'react';
import variantCatalogData from '../../data/variant-catalog.json';
import { applyStorefrontVariantOverride } from '../lib/admin/store';
import { loadStorefrontAdminState } from '../lib/admin/storefront-state';

interface VariantCatalogEntry {
  productId: number;
  variantId: number;
  handle: string;
  title: string;
  variantTitle: string;
  image: string | null;
  price: number;
  compareAtPrice: number | null;
  available: boolean;
}

const variantCatalog = variantCatalogData as Record<string, VariantCatalogEntry>;

function formatPrice(cents: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
}

interface RuntimeVariant {
  id: number;
  title: string;
  option1: string | null;
  option2: string | null;
  option3: string | null;
  price: number;
  available: boolean;
  featured_image?: { src: string } | null;
}

interface RuntimeProduct {
  id: number;
  handle: string;
  title: string;
  featured_image: string | null;
  variants: RuntimeVariant[];
  options: Array<{ name: string; position: number; values: string[] }>;
}

function getRuntimeProduct(): RuntimeProduct | null {
  const element = document.getElementById('sq-product-data');
  if (!element?.textContent) return null;
  try {
    return JSON.parse(element.textContent) as RuntimeProduct;
  } catch {
    return null;
  }
}

function showToast(message: string) {
  let toast = document.getElementById('sq-runtime-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'sq-runtime-toast';
    toast.className = 'sq-runtime-toast';
    toast.setAttribute('role', 'status');
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.add('is-visible');
  window.setTimeout(() => toast?.classList.remove('is-visible'), 4200);
}

function setSubmenu(item: Element, open: boolean) {
  const button = item.querySelector(':scope > .menu-list__trigger .menu-list__disclosure');
  const submenu = item.querySelector(':scope > .menu-list__submenu');
  button?.setAttribute('aria-expanded', String(open));
  item.classList.toggle('is-menu-open', open);
  if (open) submenu?.removeAttribute('inert');
  else submenu?.setAttribute('inert', '');
}

function findVariant(form: HTMLFormElement, product: RuntimeProduct): RuntimeVariant | null {
  const data = new FormData(form);
  const requestedId = Number(data.get('id'));
  const exact = product.variants.find((variant) => variant.id === requestedId);
  if (exact) return exact;
  const selectedOptions = product.options.map((option) => String(data.get(`options[${option.name}]`) || ''));
  if (selectedOptions.some(Boolean)) {
    const matched = product.variants.find((variant) => [variant.option1, variant.option2, variant.option3]
      .every((value, index) => !selectedOptions[index] || value === selectedOptions[index]));
    if (matched) return matched;
  }
  return product.variants.find((variant) => variant.available) || product.variants[0] || null;
}

async function handleProductSubmit(form: HTMLFormElement, event: SubmitEvent) {
  const product = getRuntimeProduct();
  if (!product) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  const variant = findVariant(form, product);
  if (!variant) {
    showToast('This configuration is currently unavailable.');
    return;
  }
  const data = new FormData(form);
  const quantity = Math.max(1, Number(data.get('quantity')) || 1);
  const sourceEntry = variantCatalog[String(variant.id)];
  if (sourceEntry) {
    try {
      const { state: adminState } = await loadStorefrontAdminState();
      const entry = applyStorefrontVariantOverride(sourceEntry, adminState.products[sourceEntry.handle]);
      if (!entry.available) {
        showToast('The selected configuration is sold out.');
        return;
      }
      window.dispatchEvent(new CustomEvent('sq:cart-add', { detail: { ...entry, quantity } }));
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Unable to verify current product availability.');
    }
    return;
  }
  if (!variant.available) {
    showToast('The selected configuration is sold out.');
    return;
  }
  window.dispatchEvent(new CustomEvent('sq:cart-add', {
    detail: {
      productId: product.id,
      variantId: variant.id,
      handle: product.handle,
      title: product.title,
      variantTitle: variant.title,
      image: variant.featured_image?.src || product.featured_image,
      price: variant.price,
      quantity,
    },
  }));
}

async function updateVariantSelection(input: HTMLInputElement) {
  const variantId = input.dataset.variantId;
  if (!variantId) return;
  const sourceEntry = variantCatalog[variantId];
  if (!sourceEntry) return;
  if (input.name) {
    document.querySelectorAll<HTMLInputElement>(`input[name="${CSS.escape(input.name)}"]`).forEach((option) => {
      option.dataset.currentChecked = String(option === input);
    });
  }
  document.querySelectorAll<HTMLInputElement>('form[data-type="add-to-cart-form"] input[name="id"]').forEach((field) => {
    field.value = variantId;
    field.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const scope = input.closest('.product-info') || document;
  try {
    const { state } = await loadStorefrontAdminState();
    const entry = applyStorefrontVariantOverride(sourceEntry, state.products[sourceEntry.handle]);
    scope.querySelectorAll<HTMLElement>('.price-item--regular, [data-product-price]').forEach((element) => {
      element.textContent = formatPrice(entry.price);
    });
    scope.querySelectorAll<HTMLButtonElement>('form[data-type="add-to-cart-form"] button[type="submit"]').forEach((button) => {
      button.disabled = !entry.available;
      button.setAttribute('aria-disabled', String(!entry.available));
    });
    if (entry.image && window.matchMedia('(max-width: 749px)').matches) {
      const image = Array.from(document.querySelectorAll<HTMLImageElement>('media-gallery .product-media__image'))
        .find((candidate) => candidate.getAttribute('src') === entry.image);
      image?.closest('.product-media-container')?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'start' });
    }
  } catch (error) {
    scope.querySelectorAll<HTMLButtonElement>('form[data-type="add-to-cart-form"] button[type="submit"]').forEach((button) => {
      button.disabled = true;
      button.setAttribute('aria-disabled', 'true');
    });
    showToast(error instanceof Error ? error.message : 'Unable to load current product information.');
  }
}

function openMediaDialog(button: Element) {
  const gallery = button.closest('media-gallery');
  const dialog = gallery?.querySelector<HTMLDialogElement>('dialog');
  if (!gallery || !dialog) return;
  const buttons = Array.from(gallery.querySelectorAll('.product-media-container__zoom-button'));
  const index = Math.max(0, buttons.indexOf(button));
  dialog.showModal();
  const slides = Array.from(dialog.querySelectorAll('[data-media-id]'));
  window.requestAnimationFrame(() => slides[index]?.scrollIntoView({ block: 'nearest', inline: 'start' }));
}

export function SourceRuntime() {
  useEffect(() => {
    const cleanups: Array<() => void> = [];
    const removeLegacyProductControls = () => {
      document.querySelectorAll('.sq-ebay, .sqsb-card[href="#sq-shield-returns"], #sq-shield-returns').forEach((element) => element.remove());
    };
    removeLegacyProductControls();
    const legacyProductControlsObserver = new MutationObserver(removeLegacyProductControls);
    legacyProductControlsObserver.observe(document.documentElement, { childList: true, subtree: true });
    cleanups.push(() => legacyProductControlsObserver.disconnect());
    const shopifyWindow = window as unknown as { Shopify?: { routes?: { root?: string } } };
    shopifyWindow.Shopify = { ...shopifyWindow.Shopify, routes: { ...shopifyWindow.Shopify?.routes, root: '/' } };
    const previousFetch = window.fetch;
    const localFetch: typeof window.fetch = async (input, init) => {
      const requestUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const url = new URL(requestUrl, window.location.origin);
      if (!url.pathname.endsWith('/cart/add.js')) return previousFetch(input, init);
      try {
        const body = typeof init?.body === 'string' ? JSON.parse(init.body) as {
          id?: string | number;
          quantity?: number;
          items?: Array<{ id: string | number; quantity?: number }>;
        } : {};
        const requested = body.items?.length ? body.items : [{ id: body.id || '', quantity: body.quantity }];
        const accepted: Array<{ id: number; quantity: number }> = [];
        const { state: adminState } = await loadStorefrontAdminState();
        for (const item of requested) {
          const sourceEntry = variantCatalog[String(item.id)];
          const entry = sourceEntry
            ? applyStorefrontVariantOverride(sourceEntry, adminState.products[sourceEntry.handle])
            : null;
          if (!entry || !entry.available) throw new Error('One of the selected variants is unavailable.');
          const quantity = Math.max(1, Number(item.quantity) || 1);
          window.dispatchEvent(new CustomEvent('sq:cart-add', { detail: { ...entry, quantity } }));
          accepted.push({ id: entry.variantId, quantity });
        }
        return new Response(JSON.stringify({ items: accepted }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      } catch (error) {
        const description = error instanceof Error ? error.message : 'Unable to add this configuration.';
        return new Response(JSON.stringify({ description }), { status: 422, headers: { 'Content-Type': 'application/json' } });
      }
    };
    window.fetch = localFetch;
    cleanups.push(() => { window.fetch = previousFetch; });

    const menuItems = Array.from(document.querySelectorAll('.menu-list__list-item'));
    for (const item of menuItems) {
      const button = item.querySelector(':scope > .menu-list__trigger .menu-list__disclosure');
      if (!button) continue;
      let closeTimer: number | undefined;
      const open = () => {
        window.clearTimeout(closeTimer);
        setSubmenu(item, true);
      };
      const close = () => {
        window.clearTimeout(closeTimer);
        closeTimer = window.setTimeout(() => setSubmenu(item, false), 400);
      };
      const toggle = (event: Event) => {
        event.preventDefault();
        event.stopPropagation();
        setSubmenu(item, true);
      };
      item.addEventListener('pointerenter', open);
      item.addEventListener('pointerleave', close);
      item.addEventListener('focusin', open);
      button.addEventListener('click', toggle);
      cleanups.push(() => {
        item.removeEventListener('pointerenter', open);
        item.removeEventListener('pointerleave', close);
        window.clearTimeout(closeTimer);
        item.removeEventListener('focusin', open);
        button.removeEventListener('click', toggle);
      });
    }

    const mobileDrawers = Array.from(document.querySelectorAll<HTMLDetailsElement>('details.menu-drawer-container'));
    for (const drawer of mobileDrawers) {
      const syncDrawer = () => {
        drawer.classList.toggle('menu-open', drawer.open);
        drawer.querySelector('.menu-drawer__backdrop')?.toggleAttribute('data-visible', drawer.open);
      };
      drawer.addEventListener('toggle', syncDrawer);
      syncDrawer();
      cleanups.push(() => drawer.removeEventListener('toggle', syncDrawer));
    }

    const handleClick = (event: MouseEvent) => {
      const target = event.target as Element | null;
      const languageButton = target?.closest<HTMLButtonElement>('button[name="language_code"]');
      if (languageButton) {
        event.preventDefault();
        event.stopImmediatePropagation();
        const language = languageButton.value;
        localStorage.setItem('sq-demo-language', language);
        document.documentElement.lang = language;
        showToast(`Language preference saved: ${languageButton.textContent?.trim() || language}. Catalog text remains in English in this front-end demo.`);
        return;
      }
      const cartButton = target?.closest('[data-testid="cart-drawer-trigger"], [aria-controls="cart-drawer"]');
      if (cartButton) {
        event.preventDefault();
        event.stopImmediatePropagation();
        window.dispatchEvent(new Event('sq:cart-open'));
        return;
      }
      const searchButton = target?.closest('button[aria-controls*="search"], search-button button, .search-action button');
      if (searchButton) {
        event.preventDefault();
        event.stopImmediatePropagation();
        window.location.assign('/search');
        return;
      }
      const menuClose = target?.closest('.menu-drawer__close-button, .menu-drawer__backdrop');
      if (menuClose) {
        event.preventDefault();
        const drawer = menuClose.closest('details.menu-drawer-container');
        drawer?.removeAttribute('open');
        return;
      }
      const zoomButton = target?.closest('.product-media-container__zoom-button');
      if (zoomButton) {
        event.preventDefault();
        openMediaDialog(zoomButton);
        return;
      }
      const zoomClose = target?.closest('.dialog-zoomed-gallery__close-button');
      if (zoomClose) {
        event.preventDefault();
        zoomClose.closest('dialog')?.close();
        return;
      }
      const dot = target?.closest<HTMLElement>('slideshow-component [ref="dots[]"]');
      if (dot) {
        event.preventDefault();
        const slideshow = dot.closest('slideshow-component');
        const dots = Array.from(slideshow?.querySelectorAll('[ref="dots[]"]') || []);
        const slides = Array.from(slideshow?.querySelectorAll('.product-media-container') || []);
        const index = dots.indexOf(dot);
        dots.forEach((item, itemIndex) => item.setAttribute('aria-selected', String(itemIndex === index)));
        slides[index]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'start' });
        return;
      }
      const thumbnail = target?.closest('.dialog-thumbnails-list__thumbnail');
      if (thumbnail) {
        event.preventDefault();
        const dialog = thumbnail.closest('dialog');
        const thumbnails = Array.from(dialog?.querySelectorAll('.dialog-thumbnails-list__thumbnail') || []);
        const slides = Array.from(dialog?.querySelectorAll('[data-media-id]') || []);
        const index = thumbnails.indexOf(thumbnail);
        thumbnails.forEach((item, itemIndex) => item.setAttribute('aria-selected', String(itemIndex === index)));
        slides[index]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'start' });
        return;
      }
      if (target instanceof HTMLDialogElement && target.open) {
        target.close();
        return;
      }
      const drawerButton = target?.closest('button[aria-controls="header-drawer"]');
      if (drawerButton) {
        event.preventDefault();
        const drawer = document.getElementById('header-drawer');
        const open = !drawer?.classList.contains('is-open');
        drawer?.classList.toggle('is-open', open);
        drawerButton.setAttribute('aria-expanded', String(open));
        document.body.classList.toggle('sq-menu-open', open);
        if (open) drawer?.removeAttribute('inert');
        else drawer?.setAttribute('inert', '');
        return;
      }
      const quantityButton = target?.closest('button[name="minus"], button[name="plus"], [class*="quantity"] button');
      if (quantityButton) {
        const container = quantityButton.parentElement;
        const input = container?.querySelector('input[name="quantity"], input[name="updates[]"], input[type="number"]') as HTMLInputElement | null;
        if (input) {
          event.preventDefault();
          const label = `${quantityButton.getAttribute('name') || ''} ${quantityButton.getAttribute('aria-label') || ''} ${quantityButton.textContent || ''}`.toLowerCase();
          const decrease = /minus|decrease|−|-/.test(label);
          const minimum = Number(input.min) || 1;
          input.value = String(Math.max(minimum, (Number(input.value) || minimum) + (decrease ? -1 : 1)));
          input.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }
    };

    const handleSubmit = (event: SubmitEvent) => {
      const form = event.target as HTMLFormElement;
      if (form.matches('form[action*="/cart/add"]')) {
        handleProductSubmit(form, event);
        return;
      }
      if (form.matches('form[action*="/contact"], form[action*="/localization"]')) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (form.action.includes('/localization')) {
          const locale = String(new FormData(form).get('locale') || 'en');
          document.documentElement.lang = locale;
          window.localStorage.setItem('sq-demo-language', locale);
          showToast(`Language preference saved: ${locale.toUpperCase()}. Catalog content remains in English in this demo.`);
        } else {
          showToast('Thank you. This demo captured the form interaction; no message was sent.');
          form.reset();
        }
      }
    };

    const handleChange = (event: Event) => {
      const target = event.target as HTMLElement | null;
      if (target instanceof HTMLInputElement && target.type === 'radio' && target.dataset.variantId) {
        void updateVariantSelection(target);
      }
      if (target instanceof HTMLSelectElement && target.matches('select[name="locale"]')) {
        target.closest('form')?.requestSubmit();
      }
    };

    document.addEventListener('click', handleClick, true);
    document.addEventListener('submit', handleSubmit, true);
    document.addEventListener('change', handleChange, true);
    cleanups.push(() => {
      document.removeEventListener('click', handleClick, true);
      document.removeEventListener('submit', handleSubmit, true);
      document.removeEventListener('change', handleChange, true);
    });

    const scripts = Array.from(document.querySelectorAll<HTMLScriptElement>('[data-source-fragment] script[data-sq-inline-script]:not([data-sq-executed])'));
    for (const original of scripts) {
      original.dataset.sqExecuted = 'true';
      const script = document.createElement('script');
      for (const attribute of Array.from(original.attributes)) {
        if (!['type', 'data-sq-inline-script', 'data-sq-script-type', 'data-sq-executed', 'nonce'].includes(attribute.name)) {
          script.setAttribute(attribute.name, attribute.value);
        }
      }
      script.type = original.dataset.sqScriptType || 'text/javascript';
      script.textContent = original.textContent;
      original.replaceWith(script);
    }

    const requestedVariant = new URLSearchParams(window.location.search).get('variant');
    if (requestedVariant && variantCatalog[requestedVariant]) {
      const input = document.querySelector<HTMLInputElement>(`input[data-variant-id="${CSS.escape(requestedVariant)}"]`);
      if (input) {
        input.checked = true;
        void updateVariantSelection(input);
      } else {
        document.querySelectorAll<HTMLInputElement>('form[data-type="add-to-cart-form"] input[name="id"]').forEach((field) => {
          field.value = requestedVariant;
        });
      }
    }

    const updateHeaderMode = () => {
      const header = document.getElementById('header-component');
      const compact = window.innerWidth < 1200 || window.matchMedia('(pointer: coarse)').matches;
      header?.setAttribute('data-menu-style', compact ? 'drawer' : 'menu');
    };
    updateHeaderMode();
    window.addEventListener('resize', updateHeaderMode, { passive: true });
    cleanups.push(() => window.removeEventListener('resize', updateHeaderMode));

    const savedLocale = window.localStorage.getItem('sq-demo-language');
    if (savedLocale) document.documentElement.lang = savedLocale;
    return () => cleanups.forEach((cleanup) => cleanup());
  }, []);

  return null;
}
